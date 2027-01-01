import React, { useMemo, useState } from 'react';
import {
  Shuffle,
  Play,
  Gamepad2,
  RotateCcw,
  CheckCircle2,
  XCircle,
  History,
  ListChecks,
  Search,
  Award,
  Layers,
  AlertCircle,
  Trash2,
  X
} from 'lucide-react';
import {
  AcademicArea,
  Question,
  RandomPracticeState,
  TargetArea
} from '../types';
import { AREA_EXAM_CONFIGS } from '../constants';
import {
  getAvailableProcesses,
  getProcessBadgeStyle,
  getQuestionProcess,
  getQuestionWeek,
  matchesQuestionArea,
  matchesSubject,
  shuffleArray
} from '../utils';

interface RandomPracticeViewProps {
  subjectName: string;
  courseName?: string;
  questions: Question[];
  randomPractice?: RandomPracticeState;
  onStartRound: (
    selectedQuestions: Question[],
    mode: 'CLASSIC' | 'QUIZZIZ',
    title: string,
    meta: { process?: string; area?: AcademicArea; course?: string; subject: string; isMistakesReview?: boolean }
  ) => void;
  onReset: (resetType: 'POOL_ONLY' | 'ALL') => void;
  onToast?: (message: string) => void;
  onBack: () => void;
}

const PRESET_COUNTS = [5, 10, 15];

const AREA_SHORT_LABELS: { area: TargetArea; short: string }[] = [
  { area: 'Biomédicas', short: 'Bio' },
  { area: 'Ingenierías', short: 'Ing' },
  { area: 'Sociales', short: 'Soc' }
];

function getOfficialCountForArea(subjectName: string, area: TargetArea): number | null {
  const config = AREA_EXAM_CONFIGS[area];
  if (!config) return null;
  for (const cat of Object.values(config)) {
    if (cat.subjects.some(s => matchesSubject(s, subjectName))) {
      return cat.count;
    }
  }
  return null;
}

export const RandomPracticeView: React.FC<RandomPracticeViewProps> = ({
  subjectName,
  courseName,
  questions,
  randomPractice,
  onStartRound,
  onReset,
  onToast,
  onBack
}) => {
  const [roundSize, setRoundSize] = useState<number>(10);
  const [mistakesLimit, setMistakesLimit] = useState<number>(0); // 0 means all failed questions
  const [selectedProcess, setSelectedProcess] = useState<string>('');
  const [selectedArea, setSelectedArea] = useState<AcademicArea>('Todas');
  const [activeTab, setActiveTab] = useState<'HISTORY' | 'PLAYED'>('HISTORY');
  const [playedFilter, setPlayedFilter] = useState<'ALL' | 'CORRECT' | 'WRONG'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showResetModal, setShowResetModal] = useState(false);

  // Subject question bank (already filtered to this subject by parent)
  const studyBank = useMemo(() => {
    return (questions || []).filter(q => Boolean(q && q.id));
  }, [questions]);

  const availableProcesses = useMemo(() => getAvailableProcesses(studyBank), [studyBank]);

  const state: RandomPracticeState = useMemo(
    () =>
      randomPractice || {
        playedQuestionIds: [],
        correctQuestionIds: [],
        totalCorrect: 0,
        totalAnswered: 0,
        sessions: []
      },
    [randomPractice]
  );

  const playedSet = useMemo(() => new Set(state.playedQuestionIds), [state.playedQuestionIds]);
  const correctSet = useMemo(() => new Set(state.correctQuestionIds), [state.correctQuestionIds]);

  const studyBankMap = useMemo(() => {
    return new Map(studyBank.map(q => [q.id, q]));
  }, [studyBank]);

  // Global progress counts across the whole study bank (ignoring dead IDs if questions were deleted)
  const validPlayedIds = useMemo(
    () => state.playedQuestionIds.filter(id => studyBankMap.has(id)),
    [state.playedQuestionIds, studyBankMap]
  );

  const globalProgressPct = studyBank.length > 0 ? (validPlayedIds.length / studyBank.length) * 100 : 0;
  const averagePct = state.totalAnswered > 0 ? (state.totalCorrect / state.totalAnswered) * 100 : null;
  const bestSession = useMemo(() => {
    if (state.sessions.length === 0) return null;
    return state.sessions.reduce((best, s) => (s.percentage > best.percentage ? s : best), state.sessions[0]);
  }, [state.sessions]);

  // Filtered pool matching current optional filters inside this subject
  const filteredPool = useMemo(() => {
    return studyBank.filter(q => {
      if (selectedProcess && getQuestionProcess(q) !== selectedProcess) return false;
      if (selectedArea !== 'Todas' && !matchesQuestionArea(q, selectedArea)) return false;
      return true;
    });
  }, [studyBank, selectedProcess, selectedArea]);

  const unplayedPool = useMemo(
    () => filteredPool.filter(q => !playedSet.has(q.id)),
    [filteredPool, playedSet]
  );

  const effectiveCount = Math.min(Math.max(1, roundSize || 1), unplayedPool.length);

  // Official exam question counts per admission area for this subject (grouped if identical)
  const areaCountPresets = useMemo(() => {
    const groups = new Map<number, { count: number; areas: TargetArea[]; shorts: string[] }>();
    AREA_SHORT_LABELS.forEach(({ area, short }) => {
      const c = getOfficialCountForArea(subjectName, area);
      if (c === null || c <= 0) return;
      if (!groups.has(c)) {
        groups.set(c, { count: c, areas: [], shorts: [] });
      }
      const g = groups.get(c)!;
      g.areas.push(area);
      g.shorts.push(short);
    });
    return Array.from(groups.values()).sort((a, b) => a.count - b.count);
  }, [subjectName]);

  // Failed questions recorded in this subject's random practice
  const wrongQuestions = useMemo(() => {
    return validPlayedIds
      .filter(id => !correctSet.has(id))
      .map(id => studyBankMap.get(id))
      .filter((q): q is Question => Boolean(q));
  }, [validPlayedIds, correctSet, studyBankMap]);

  const effectiveMistakesCount =
    mistakesLimit > 0 ? Math.min(mistakesLimit, wrongQuestions.length) : wrongQuestions.length;

  const handleStartMistakesExam = (mode: 'CLASSIC' | 'QUIZZIZ') => {
    if (wrongQuestions.length === 0) {
      if (onToast) onToast(`No tienes preguntas falladas pendientes en ${subjectName}.`);
      return;
    }
    const picked = shuffleArray(wrongQuestions).slice(0, effectiveMistakesCount);
    onStartRound(picked, mode, `Falladas de ${subjectName} (${picked.length})`, {
      course: courseName,
      subject: subjectName,
      isMistakesReview: true
    });
  };

  const handleStart = (mode: 'CLASSIC' | 'QUIZZIZ') => {
    if (unplayedPool.length === 0) {
      if (onToast) onToast(`No quedan preguntas sin jugar de ${subjectName} con los filtros actuales. Reinicia el ciclo para volver a practicar.`);
      return;
    }
    const picked = shuffleArray(unplayedPool).slice(0, effectiveCount);
    const labelParts = [`${subjectName} al azar (${picked.length})`];
    if (selectedProcess) labelParts.push(selectedProcess);

    onStartRound(picked, mode, labelParts.join(' • '), {
      process: selectedProcess || undefined,
      area: selectedArea !== 'Todas' ? selectedArea : undefined,
      course: courseName,
      subject: subjectName
    });
  };

  // Played question records for the searchable log tab
  const playedQuestionItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return [...validPlayedIds]
      .reverse()
      .map(id => {
        const q = studyBankMap.get(id);
        if (!q) return null;
        const isCorrect = correctSet.has(id);
        return { q, isCorrect };
      })
      .filter((item): item is { q: Question; isCorrect: boolean } => {
        if (!item) return false;
        if (playedFilter === 'CORRECT' && !item.isCorrect) return false;
        if (playedFilter === 'WRONG' && item.isCorrect) return false;
        if (query) {
          const hay = `${item.q.subject} ${item.q.topic} ${item.q.questionText}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      });
  }, [validPlayedIds, studyBankMap, correctSet, playedFilter, searchQuery]);

  const formatDate = (ts: number) => {
    try {
      return new Intl.DateTimeFormat('es-PE', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(ts));
    } catch {
      return '';
    }
  };

  const hasActiveFilters = Boolean(selectedProcess || selectedArea !== 'Todas');

  return (
    <div id="random-practice-root" className="max-w-6xl mx-auto space-y-6 py-2 sm:py-4 animate-fade-in">
      {/* Header & Top Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-gray-500 dark:text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400 mb-2 transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.75} d="M15 19l-7-7 7-7" />
            </svg>
            Volver a {subjectName}
          </button>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-lg shadow-emerald-500/20 shrink-0">
              <Shuffle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black uppercase tracking-widest text-teal-600 dark:text-teal-400">
                  Práctica Aleatoria
                </span>
                {courseName && (
                  <span className="text-[10px] font-bold text-gray-400 dark:text-gray-500">
                    • {courseName}
                  </span>
                )}
              </div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-gray-800 dark:text-gray-100">
                {subjectName}
              </h2>
              <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
                Ruta alternativa para jugar todo el banco de {subjectName} al azar, sin repetir preguntas y calculando tu promedio.
              </p>
            </div>
          </div>
        </div>

        {(validPlayedIds.length > 0 || state.sessions.length > 0) && (
          <button
            type="button"
            onClick={() => setShowResetModal(true)}
            className="self-start sm:self-center inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-gray-700 dark:text-gray-200 hover:border-rose-300 hover:text-rose-600 dark:hover:border-rose-800 dark:hover:text-rose-400 transition-all shadow-sm"
          >
            <RotateCcw className="w-4 h-4" />
            Reiniciar ciclo
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Progress card */}
        <div className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-md col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-widest text-teal-600 dark:text-teal-400 mb-1.5">
            <span>Progreso en {subjectName}</span>
            <Layers className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-baseline gap-1.5 font-mono">
            <span className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">
              {validPlayedIds.length}
            </span>
            <span className="text-sm font-bold text-gray-400 dark:text-gray-500">
              / {studyBank.length}
            </span>
          </div>
          <div className="h-2 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden mt-2.5">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full transition-all duration-500"
              style={{ width: `${globalProgressPct}%` }}
            />
          </div>
          <p className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 mt-1.5">
            {studyBank.length - validPlayedIds.length} preguntas restantes sin salir
          </p>
        </div>

        {/* Average accuracy card */}
        <div className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-md">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400 mb-1.5">
            <span>Promedio al azar</span>
            <Award className="w-3.5 h-3.5" />
          </div>
          <div className="text-2xl sm:text-3xl font-black font-mono text-gray-900 dark:text-white">
            {averagePct !== null ? `${averagePct.toFixed(1)}%` : '—'}
          </div>
          <p className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 mt-1">
            {state.totalAnswered > 0
              ? `${state.totalCorrect} aciertos de ${state.totalAnswered}`
              : 'Completa tu primera ronda'}
          </p>
        </div>

        {/* Estimated score / 100 */}
        <div className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-md">
          <div className="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400 mb-1.5">
            Nota aprox. / 100
          </div>
          <div className="text-2xl sm:text-3xl font-black font-mono text-gray-900 dark:text-white">
            {averagePct !== null ? averagePct.toFixed(1) : '—'}
          </div>
          <p className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 mt-1">
            {bestSession ? `Mejor ronda: ${bestSession.percentage.toFixed(0)}%` : 'Sin rondas registradas'}
          </p>
        </div>

        {/* Rounds count */}
        <div className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-md col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400 mb-1.5">
            <span>Rondas jugadas</span>
            <History className="w-3.5 h-3.5" />
          </div>
          <div className="text-2xl sm:text-3xl font-black font-mono text-gray-900 dark:text-white">
            {state.sessions.length}
          </div>
          <p className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 mt-1">
            {state.sessions.length > 0
              ? `Última: ${state.sessions[0].score}/${state.sessions[0].total} (${state.sessions[0].percentage.toFixed(0)}%)`
              : 'Empieza cuando estés listo'}
          </p>
        </div>
      </div>

      {/* Round Configurator Card */}
      <div className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl sm:rounded-3xl p-5 sm:p-7 shadow-xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-black text-gray-800 dark:text-gray-100">
              Configurar nueva ronda al azar
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Solo se eligen preguntas que aún no hayan salido en prácticas aleatorias anteriores.
            </p>
          </div>
          <span className={`self-start sm:self-center text-xs font-black px-3 py-1.5 rounded-full font-mono ${
            unplayedPool.length > 0
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70'
              : 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70'
          }`}>
            {unplayedPool.length} disponibles sin repetir
          </span>
        </div>

        {/* Optional Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-1">
              Proceso (opcional)
            </label>
            <select
              value={selectedProcess}
              onChange={(e) => setSelectedProcess(e.target.value)}
              className="w-full bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl py-2.5 px-3 text-xs font-bold text-gray-800 dark:text-gray-100 outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
            >
              <option value="">Todos los procesos</option>
              {availableProcesses.map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-1">
              Área (opcional)
            </label>
            <select
              value={selectedArea}
              onChange={(e) => setSelectedArea(e.target.value as AcademicArea)}
              className="w-full bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl py-2.5 px-3 text-xs font-bold text-gray-800 dark:text-gray-100 outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
            >
              <option value="Todas">Todas las áreas</option>
              <option value="Biomédicas">Biomédicas</option>
              <option value="Ingenierías">Ingenierías</option>
              <option value="Sociales">Sociales</option>
            </select>
          </div>
        </div>

        {/* Question Count Selection */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500">
              Cantidad de preguntas para esta ronda
            </label>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSelectedProcess('');
                  setSelectedArea('Todas');
                }}
                className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                Limpiar filtros
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {PRESET_COUNTS.map(n => {
              const disabled = unplayedPool.length === 0;
              const isSelected = roundSize === n;
              return (
                <button
                  key={`fixed-${n}`}
                  type="button"
                  disabled={disabled}
                  onClick={() => setRoundSize(n)}
                  className={`px-4 py-2 rounded-xl text-xs font-black font-mono transition-all border ${
                    isSelected
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
                      : 'bg-gray-50 dark:bg-slate-800 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-slate-700 hover:border-emerald-400'
                  } disabled:opacity-40 disabled:cursor-not-allowed`}
                >
                  {n}
                </button>
              );
            })}

            {areaCountPresets.length > 0 && (
              <>
                <span className="hidden sm:inline-block h-5 w-px bg-gray-200 dark:bg-slate-700 mx-0.5" aria-hidden="true" />
                {areaCountPresets.map(preset => {
                  const disabled = unplayedPool.length === 0;
                  const isSelected = roundSize === preset.count;
                  const isActiveAreaMatch =
                    selectedArea !== 'Todas' && preset.areas.includes(selectedArea as TargetArea);
                  return (
                    <button
                      key={`area-${preset.count}-${preset.shorts.join('-')}`}
                      type="button"
                      disabled={disabled}
                      onClick={() => setRoundSize(preset.count)}
                      title={`Cantidad oficial en ${preset.areas.join(' / ')} (${preset.count} preguntas)`}
                      className={`px-3 py-2 rounded-xl text-xs font-black transition-all border flex items-center gap-1.5 ${
                        isSelected
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-md'
                          : isActiveAreaMatch
                          ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700 hover:border-indigo-500'
                          : 'bg-gray-50 dark:bg-slate-800 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-slate-700 hover:border-indigo-400'
                      } disabled:opacity-40 disabled:cursor-not-allowed`}
                    >
                      <span className="font-mono">{preset.count}</span>
                      <span className={`text-[10px] font-bold uppercase ${isSelected ? 'text-indigo-100' : 'text-indigo-600 dark:text-indigo-400'}`}>
                        {preset.shorts.join('/')}
                      </span>
                    </button>
                  );
                })}
              </>
            )}

            {unplayedPool.length > 0 && (
              <button
                type="button"
                onClick={() => setRoundSize(unplayedPool.length)}
                className={`px-4 py-2 rounded-xl text-xs font-black transition-all border ${
                  roundSize === unplayedPool.length
                    ? 'bg-teal-600 text-white border-teal-600 shadow-md'
                    : 'bg-gray-50 dark:bg-slate-800 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-slate-700 hover:border-teal-400'
                }`}
              >
                Todas ({unplayedPool.length})
              </button>
            )}

            <div className="flex items-center gap-2 ml-auto">
              <span className="text-[11px] font-bold text-gray-400">Otra:</span>
              <input
                type="number"
                min={1}
                max={Math.max(1, unplayedPool.length)}
                value={roundSize}
                onChange={(e) => setRoundSize(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="w-20 px-2.5 py-2 rounded-xl bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-center text-xs font-black font-mono text-gray-800 dark:text-gray-100 outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>
        </div>

        {/* Empty state or Start buttons */}
        {unplayedPool.length === 0 ? (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-2xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-black text-amber-900 dark:text-amber-200">
                  {filteredPool.length === 0
                    ? 'No hay preguntas con los filtros seleccionados'
                    : '¡Completaste todas las preguntas disponibles en aleatorio!'}
                </p>
                <p className="text-xs text-amber-700/90 dark:text-amber-300/80 mt-0.5">
                  {filteredPool.length === 0
                    ? 'Prueba quitando algún filtro para ampliar el banco.'
                    : 'Reinicia el ciclo para volver a sortear las preguntas sin perder tu historial y promedio.'}
                </p>
              </div>
            </div>
            {filteredPool.length > 0 && (
              <button
                type="button"
                onClick={() => setShowResetModal(true)}
                className="shrink-0 bg-amber-600 hover:bg-amber-700 text-white px-4 py-2.5 rounded-xl text-xs font-black shadow-md transition-all"
              >
                Reiniciar ciclo
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => handleStart('CLASSIC')}
              className="py-4 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm sm:text-base shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Iniciar Clásico ({effectiveCount} preg.)</span>
            </button>

            <button
              type="button"
              onClick={() => handleStart('QUIZZIZ')}
              className="py-4 px-5 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-black text-sm sm:text-base shadow-lg shadow-indigo-600/20 flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
            >
              <Gamepad2 className="w-5 h-5" />
              <span>Jugar Practix ({effectiveCount} preg.)</span>
            </button>
          </div>
        )}
      </div>

      {/* Failed Questions Review Exam Card */}
      {wrongQuestions.length > 0 && (
        <div className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
              <XCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-black text-amber-950 dark:text-amber-100">
                  Examen de preguntas falladas
                </h3>
                <span className="text-[11px] font-black font-mono px-2.5 py-0.5 rounded-full bg-amber-600 text-white">
                  {wrongQuestions.length} {wrongQuestions.length === 1 ? 'fallada' : 'falladas'}
                </span>
              </div>
              <p className="text-xs text-amber-800/85 dark:text-amber-200/75 mt-0.5">
                Repasa solo las preguntas que fallaste al azar en {subjectName}. Al acertarlas pasarán a acertadas sin afectar tu promedio inicial.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
            {wrongQuestions.length > 5 && (
              <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800/60">
                <span className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-300">Cant:</span>
                <input
                  type="number"
                  min={1}
                  max={wrongQuestions.length}
                  value={effectiveMistakesCount}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    if (!val || val < 1) {
                      setMistakesLimit(1);
                    } else {
                      setMistakesLimit(Math.min(val, wrongQuestions.length));
                    }
                  }}
                  className="w-12 text-center text-xs font-black font-mono bg-transparent text-gray-800 dark:text-gray-100 outline-none"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => handleStartMistakesExam('CLASSIC')}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 active:scale-[0.98] text-white text-xs font-black shadow-md shadow-amber-600/20 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Repasar Clásico ({effectiveMistakesCount})</span>
            </button>

            <button
              type="button"
              onClick={() => handleStartMistakesExam('QUIZZIZ')}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 active:scale-[0.98] text-white text-xs font-black shadow-md shadow-indigo-600/20 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <Gamepad2 className="w-4 h-4" />
              <span>Jugar Practix</span>
            </button>
          </div>
        </div>
      )}

      {/* History & Played Questions Registry */}
      <div className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl sm:rounded-3xl shadow-lg overflow-hidden">
        {/* Tabs */}
        <div className="flex items-center gap-1 p-3 border-b border-gray-100 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-800/40">
          <button
            type="button"
            onClick={() => setActiveTab('HISTORY')}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all ${
              activeTab === 'HISTORY'
                ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm border border-gray-200/80 dark:border-slate-700'
                : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Historial de rondas ({state.sessions.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('PLAYED')}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all ${
              activeTab === 'PLAYED'
                ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm border border-gray-200/80 dark:border-slate-700'
                : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            Preguntas jugadas ({validPlayedIds.length})
          </button>
        </div>

        <div className="p-4 sm:p-6">
          {activeTab === 'HISTORY' ? (
            state.sessions.length === 0 ? (
              <div className="text-center py-10 text-gray-400 dark:text-gray-500">
                <History className="w-9 h-9 mx-auto mb-2 opacity-50" />
                <p className="text-sm font-bold text-gray-600 dark:text-gray-300">
                  Aún no hay rondas aleatorias registradas
                </p>
                <p className="text-xs mt-1">
                  Cuando termines tu primera ronda verás aquí tu puntaje y el promedio acumulado.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {state.sessions.map((s, idx) => {
                  const pctColor =
                    s.percentage >= 70
                      ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60'
                      : s.percentage >= 50
                      ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60'
                      : 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60';
                  const barColor =
                    s.percentage >= 70 ? 'bg-emerald-500' : s.percentage >= 50 ? 'bg-amber-500' : 'bg-rose-500';
                  return (
                    <div
                      key={s.id}
                      className="rounded-2xl border border-gray-100 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-800/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-black text-gray-800 dark:text-gray-100">
                            Ronda #{state.sessions.length - idx}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-gray-200/80 dark:bg-slate-700 text-gray-600 dark:text-gray-300 uppercase">
                            {s.mode === 'QUIZZIZ' ? 'Practix' : 'Clásico'}
                          </span>
                          {s.course && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60">
                              {s.course}
                            </span>
                          )}
                          {s.process && (
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${getProcessBadgeStyle(s.process).bg} ${getProcessBadgeStyle(s.process).text} ${getProcessBadgeStyle(s.process).border}`}>
                              {s.process}
                            </span>
                          )}
                          {s.area && s.area !== 'Todas' && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800/60">
                              {s.area}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-semibold text-gray-400 dark:text-gray-500">
                          {formatDate(s.date)}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="w-24 sm:w-28 h-2 bg-gray-200 dark:bg-slate-700 rounded-full overflow-hidden hidden sm:block">
                          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${s.percentage}%` }} />
                        </div>
                        <div className="text-right font-mono">
                          <div className="text-sm font-black text-gray-800 dark:text-gray-100">
                            {s.score}/{s.total}
                          </div>
                        </div>
                        <span className={`text-xs font-black font-mono px-2.5 py-1 rounded-xl border min-w-[54px] text-center ${pctColor}`}>
                          {s.percentage.toFixed(0)}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-4">
              {/* Filter & search bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {([
                    { id: 'ALL', label: `Todas (${validPlayedIds.length})` },
                    { id: 'CORRECT', label: `Acertadas (${validPlayedIds.filter(id => correctSet.has(id)).length})` },
                    { id: 'WRONG', label: `Falladas (${validPlayedIds.filter(id => !correctSet.has(id)).length})` }
                  ] as const).map(tab => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPlayedFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                        playedFilter === tab.id
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap sm:flex-nowrap">
                  {wrongQuestions.length > 0 && playedFilter === 'WRONG' && (
                    <button
                      type="button"
                      onClick={() => handleStartMistakesExam('CLASSIC')}
                      className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition-all shrink-0 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Formar examen ({effectiveMistakesCount})</span>
                    </button>
                  )}

                  <div className="relative w-full sm:w-64">
                    <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar tema o texto..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-xs font-medium text-gray-800 dark:text-gray-100 outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </div>

              {playedQuestionItems.length === 0 ? (
                <div className="text-center py-10 text-gray-400 dark:text-gray-500">
                  <ListChecks className="w-9 h-9 mx-auto mb-2 opacity-50" />
                  <p className="text-sm font-bold text-gray-600 dark:text-gray-300">
                    {validPlayedIds.length === 0
                      ? `Todavía no has jugado preguntas de ${subjectName} al azar`
                      : 'No hay preguntas que coincidan con la búsqueda'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1 [scrollbar-width:thin]">
                  {playedQuestionItems.map(({ q, isCorrect }) => {
                    const week = getQuestionWeek(q);
                    return (
                      <div
                        key={q.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-gray-100 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-800/30 p-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          {isCorrect ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                              <span className="text-[11px] font-black text-indigo-700 dark:text-indigo-300 truncate max-w-[260px]">
                                {q.topic}
                              </span>
                              {week !== undefined && (
                                <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-gray-200 dark:bg-slate-700 text-gray-600 dark:text-gray-300">
                                  S{week}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-gray-600 dark:text-gray-400 line-clamp-2 break-words">
                              {q.questionText.replace(/!\[.*?\]\(.*?\)/g, '[imagen]')}
                            </p>
                          </div>
                        </div>

                        <span className={`shrink-0 text-[10px] font-black px-2 py-0.5 rounded-full uppercase ${
                          isCorrect
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}>
                          {isCorrect ? 'Acertada' : 'Fallada'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Reset Confirmation Modal */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-gray-800 dark:text-gray-100">
                    Reiniciar práctica aleatoria
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Solo afecta a {subjectName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="p-1.5 rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  onReset('POOL_ONLY');
                  setShowResetModal(false);
                }}
                className="w-full text-left p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50 transition-all"
              >
                <div className="text-sm font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                  <RotateCcw className="w-4 h-4" />
                  Reiniciar solo preguntas jugadas
                </div>
                <p className="text-xs text-emerald-700/85 dark:text-emerald-300/75 mt-1">
                  Vuelve a habilitar todo el banco de {subjectName} para jugar sin repetir, pero conserva tu promedio e historial de rondas.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  onReset('ALL');
                  setShowResetModal(false);
                }}
                className="w-full text-left p-4 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100/70 dark:hover:bg-rose-950/50 transition-all"
              >
                <div className="text-sm font-black text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <Trash2 className="w-4 h-4" />
                  Borrar todo de {subjectName}
                </div>
                <p className="text-xs text-rose-600/85 dark:text-rose-300/75 mt-1">
                  Comienza desde cero en la práctica aleatoria de {subjectName}. Tus resultados por tema y las demás materias no se borran.
                </p>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowResetModal(false)}
              className="w-full py-2.5 rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default RandomPracticeView;
