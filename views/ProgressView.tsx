import React, { useMemo, useState, useEffect } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  ChevronDown,
  ChevronUp,
  Play,
  RotateCcw,
  BookOpen,
  Calendar,
  Filter,
  TrendingUp,
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  Layers
} from 'lucide-react';
import { CourseStructure, Question, TargetArea, TopicResult } from '../types';
import {
  getQuestionWeek,
  getQuestionProcess,
  getProcessBadgeStyle,
  matchesQuestionArea,
  matchesSubject,
  normalizeSubjectName,
  getTopicResultForSubject
} from '../utils';

interface ProgressViewProps {
  questions: Question[];
  results: Record<string, TopicResult>;
  academicStructure: CourseStructure[];
  selectedArea: TargetArea;
  onPracticeTopic: (course: string, subject: string, topic: string, process?: string) => void;
  onOpenSubject: (course: string, subject: string, process?: string) => void;
}

interface TopicProgressItem {
  key: string;
  course: string;
  subject: string;
  topic: string;
  questionCount: number;
  practiced: boolean;
  score: number;
  total: number;
  accuracy: number;
  timesPracticed: number;
  lastPracticedAt?: number;
}

interface SubjectProgressItem {
  subject: string;
  course: string;
  totalTopics: number;
  practicedTopics: number;
  remainingTopics: number;
  percentage: number;
  questionCount: number;
  score: number;
  practicedQuestions: number;
  accuracy: number;
  topics: TopicProgressItem[];
}

interface CourseProgressItem {
  course: string;
  color: string;
  totalTopics: number;
  practicedTopics: number;
  remainingTopics: number;
  percentage: number;
  subjectsCount: number;
  completedSubjectsCount: number;
}

const PROGRESS_PROCESS_KEY = 'practix_progress_selected_process';
const PROGRESS_WEEK_KEY = 'practix_progress_selected_week';

type StatusFilter = 'ALL' | 'PENDING' | 'COMPLETED';
type SortMode = 'PENDING_FIRST' | 'COURSE_ORDER' | 'HIGHEST_PROGRESS' | 'ALPHA';
type ChartScope = 'SUBJECT' | 'COURSE';

const COURSE_ACCENT_STYLES: Record<string, { dot: string; bar: string; badge: string; border: string }> = {
  'Comunicación': {
    dot: 'bg-blue-500',
    bar: 'bg-blue-500',
    badge: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800/70',
    border: 'border-l-blue-500'
  },
  'Matemática': {
    dot: 'bg-indigo-500',
    bar: 'bg-indigo-500',
    badge: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/70',
    border: 'border-l-indigo-500'
  },
  'Ciencias': {
    dot: 'bg-emerald-500',
    bar: 'bg-emerald-500',
    badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
    border: 'border-l-emerald-500'
  },
  'Sociales': {
    dot: 'bg-amber-500',
    bar: 'bg-amber-500',
    badge: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
    border: 'border-l-amber-500'
  },
  'DPCC': {
    dot: 'bg-rose-500',
    bar: 'bg-rose-500',
    badge: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800/70',
    border: 'border-l-rose-500'
  },
  'Razonamiento': {
    dot: 'bg-purple-500',
    bar: 'bg-purple-500',
    badge: 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800/70',
    border: 'border-l-purple-500'
  },
  'Idioma': {
    dot: 'bg-cyan-500',
    bar: 'bg-cyan-500',
    badge: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800/70',
    border: 'border-l-cyan-500'
  }
};

const DEFAULT_ACCENT = {
  dot: 'bg-slate-500',
  bar: 'bg-slate-500',
  badge: 'bg-slate-50 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  border: 'border-l-slate-500'
};

export const ProgressView: React.FC<ProgressViewProps> = ({
  questions,
  results,
  academicStructure,
  selectedArea,
  onPracticeTopic,
  onOpenSubject
}) => {
  const [selectedProcess, setSelectedProcessState] = useState<string>(() => {
    try {
      return localStorage.getItem(PROGRESS_PROCESS_KEY) || '';
    } catch {
      return '';
    }
  });

  const [areaFilter, setAreaFilter] = useState<'ALL' | TargetArea>('ALL');
  const [selectedWeek, setSelectedWeekState] = useState<string>(() => {
    try {
      return localStorage.getItem(PROGRESS_WEEK_KEY) || '';
    } catch {
      return '';
    }
  });
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('PENDING_FIRST');
  const [chartScope, setChartScope] = useState<ChartScope>('SUBJECT');
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});
  const [highlightedSubject, setHighlightedSubject] = useState<string | null>(null);

  const setSelectedProcess = (proc: string) => {
    setSelectedProcessState(proc);
    try {
      if (proc) localStorage.setItem(PROGRESS_PROCESS_KEY, proc);
      else localStorage.removeItem(PROGRESS_PROCESS_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const setSelectedWeek = (weekKey: string) => {
    setSelectedWeekState(weekKey);
    try {
      if (weekKey) localStorage.setItem(PROGRESS_WEEK_KEY, weekKey);
      else localStorage.removeItem(PROGRESS_WEEK_KEY);
    } catch {
      // ignore storage errors
    }
  };

  // Map normalized subject -> official course name & order index
  const subjectMeta = useMemo(() => {
    const map = new Map<string, { course: string; courseOrder: number; subjectOrder: number }>();
    academicStructure.forEach((course, cIdx) => {
      if (course.name === 'Exámenes') return;
      course.subjects.forEach((subj, sIdx) => {
        const norm = normalizeSubjectName(subj);
        map.set(norm.toLowerCase(), {
          course: course.name,
          courseOrder: cIdx,
          subjectOrder: cIdx * 100 + sIdx
        });
      });
    });
    return map;
  }, [academicStructure]);

  // Filter out Exams and deleted Economia subject
  const studyQuestions = useMemo(() => {
    return (questions || []).filter(q => {
      if (!q || !q.topic) return false;
      if (q.course === 'Exámenes') return false;
      if (q.subject === 'Simulacros Oficiales' || q.subject === 'Exámenes Rendidos') return false;
      if (matchesSubject(q.subject, 'Economía')) return false;
      return true;
    });
  }, [questions]);

  // Available processes sorted by question count
  const availableProcesses = useMemo(() => {
    const counts = new Map<string, number>();
    studyQuestions.forEach(q => {
      const p = getQuestionProcess(q);
      if (p) counts.set(p, (counts.get(p) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [studyQuestions]);

  // Apply process + area filter
  const baseFilteredQuestions = useMemo(() => {
    return studyQuestions.filter(q => {
      if (selectedProcess && getQuestionProcess(q) !== selectedProcess) return false;
      if (areaFilter !== 'ALL' && !matchesQuestionArea(q, areaFilter)) return false;
      return true;
    });
  }, [studyQuestions, selectedProcess, areaFilter]);

  // Infer a topic's canonical week using explicit week on any of its questions or regex in topic name
  const topicWeekMap = useMemo(() => {
    const map = new Map<string, number | undefined>();
    baseFilteredQuestions.forEach(q => {
      const normSubj = normalizeSubjectName(q.subject);
      const tKey = `${normSubj}|${q.topic}`;
      const w = getQuestionWeek(q);
      if (w !== undefined) {
        if (!map.has(tKey) || map.get(tKey) === undefined) {
          map.set(tKey, w);
        }
      } else if (!map.has(tKey)) {
        map.set(tKey, undefined);
      }
    });
    return map;
  }, [baseFilteredQuestions]);

  // Helper to build subject/topic stats for a given list of questions
  const buildTopicsMap = (qs: Question[]) => {
    const topicsMap = new Map<string, TopicProgressItem>();
    qs.forEach(q => {
      const normSubj = normalizeSubjectName(q.subject);
      const tKey = `${normSubj}|${q.topic}`;
      const meta = subjectMeta.get(normSubj.toLowerCase());
      const resolvedCourse = meta?.course || q.course || 'Otros';

      if (!topicsMap.has(tKey)) {
        const res = getTopicResultForSubject(results, normSubj, q.topic);
        const isPracticed = Boolean(res && res.total > 0);
        const score = isPracticed ? res!.score : 0;
        const total = isPracticed ? res!.total : 0;
        topicsMap.set(tKey, {
          key: tKey,
          course: resolvedCourse,
          subject: normSubj,
          topic: q.topic,
          questionCount: 0,
          practiced: isPracticed,
          score,
          total,
          accuracy: total > 0 ? Math.round((score / total) * 100) : 0,
          timesPracticed: res?.timesPracticed ?? (isPracticed ? 1 : 0),
          lastPracticedAt: res?.lastPracticedAt
        });
      }
      topicsMap.get(tKey)!.questionCount += 1;
    });
    return Array.from(topicsMap.values());
  };

  // Compute available weeks with quick summary counts
  const availableWeeks = useMemo(() => {
    const weekGroups = new Map<string, { key: string; label: string; sortNum: number; questions: Question[] }>();

    baseFilteredQuestions.forEach(q => {
      const normSubj = normalizeSubjectName(q.subject);
      const tKey = `${normSubj}|${q.topic}`;
      const w = getQuestionWeek(q) ?? topicWeekMap.get(tKey);
      const wKey = w !== undefined ? String(w) : 'NONE';
      if (!weekGroups.has(wKey)) {
        weekGroups.set(wKey, {
          key: wKey,
          label: w !== undefined ? `Semana ${w}` : 'Sin semana',
          sortNum: w !== undefined ? w : 9999,
          questions: []
        });
      }
      weekGroups.get(wKey)!.questions.push(q);
    });

    return Array.from(weekGroups.values())
      .sort((a, b) => a.sortNum - b.sortNum)
      .map(group => {
        const topics = buildTopicsMap(group.questions);
        const totalTopics = topics.length;
        const practicedTopics = topics.filter(t => t.practiced).length;
        return {
          key: group.key,
          label: group.label,
          totalTopics,
          practicedTopics,
          percentage: totalTopics > 0 ? Math.round((practicedTopics / totalTopics) * 100) : 0,
          questionCount: group.questions.length
        };
      });
  }, [baseFilteredQuestions, topicWeekMap, results, subjectMeta]);

  // Keep selectedWeek valid when data or filters change
  useEffect(() => {
    if (availableWeeks.length === 0) {
      if (selectedWeek !== '') setSelectedWeek('');
      return;
    }
    if (selectedWeek === 'ALL') return;
    const exists = availableWeeks.some(w => w.key === selectedWeek);
    if (!exists) {
      const firstNumbered = availableWeeks.find(w => w.key !== 'NONE');
      setSelectedWeek(firstNumbered ? firstNumbered.key : availableWeeks[0].key);
    }
  }, [availableWeeks, selectedWeek]);

  // Questions inside the selected week
  const weekQuestions = useMemo(() => {
    if (!selectedWeek || selectedWeek === 'ALL') return baseFilteredQuestions;
    return baseFilteredQuestions.filter(q => {
      const normSubj = normalizeSubjectName(q.subject);
      const tKey = `${normSubj}|${q.topic}`;
      const w = getQuestionWeek(q) ?? topicWeekMap.get(tKey);
      const wKey = w !== undefined ? String(w) : 'NONE';
      return wKey === selectedWeek;
    });
  }, [baseFilteredQuestions, selectedWeek, topicWeekMap]);

  const weekTopics = useMemo(() => buildTopicsMap(weekQuestions), [weekQuestions, results, subjectMeta]);

  // Subject breakdown
  const subjectProgressList: SubjectProgressItem[] = useMemo(() => {
    const grouped = new Map<string, TopicProgressItem[]>();
    weekTopics.forEach(t => {
      if (!grouped.has(t.subject)) grouped.set(t.subject, []);
      grouped.get(t.subject)!.push(t);
    });

    return Array.from(grouped.entries()).map(([subject, topics]) => {
      const totalTopics = topics.length;
      const practicedTopics = topics.filter(t => t.practiced).length;
      const remainingTopics = totalTopics - practicedTopics;
      const questionCount = topics.reduce((sum, t) => sum + t.questionCount, 0);
      const score = topics.reduce((sum, t) => sum + t.score, 0);
      const practicedQuestions = topics.reduce((sum, t) => sum + t.total, 0);
      const sortedTopics = [...topics].sort((a, b) => {
        if (a.practiced !== b.practiced) return a.practiced ? 1 : -1;
        return a.topic.localeCompare(b.topic);
      });

      return {
        subject,
        course: topics[0]?.course || 'Otros',
        totalTopics,
        practicedTopics,
        remainingTopics,
        percentage: totalTopics > 0 ? Math.round((practicedTopics / totalTopics) * 100) : 0,
        questionCount,
        score,
        practicedQuestions,
        accuracy: practicedQuestions > 0 ? Math.round((score / practicedQuestions) * 100) : 0,
        topics: sortedTopics
      };
    });
  }, [weekTopics]);

  // Course breakdown
  const courseProgressList: CourseProgressItem[] = useMemo(() => {
    const grouped = new Map<string, SubjectProgressItem[]>();
    subjectProgressList.forEach(s => {
      if (!grouped.has(s.course)) grouped.set(s.course, []);
      grouped.get(s.course)!.push(s);
    });

    return Array.from(grouped.entries())
      .map(([course, items]) => {
        const totalTopics = items.reduce((sum, i) => sum + i.totalTopics, 0);
        const practicedTopics = items.reduce((sum, i) => sum + i.practicedTopics, 0);
        const completedSubjectsCount = items.filter(i => i.remainingTopics === 0).length;
        return {
          course,
          color: (COURSE_ACCENT_STYLES[course] || DEFAULT_ACCENT).bar,
          totalTopics,
          practicedTopics,
          remainingTopics: totalTopics - practicedTopics,
          percentage: totalTopics > 0 ? Math.round((practicedTopics / totalTopics) * 100) : 0,
          subjectsCount: items.length,
          completedSubjectsCount
        };
      })
      .sort((a, b) => {
        const idxA = academicStructure.findIndex(c => c.name === a.course);
        const idxB = academicStructure.findIndex(c => c.name === b.course);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        return a.course.localeCompare(b.course);
      });
  }, [subjectProgressList, academicStructure]);

  // Filtered & sorted list for display
  const displayedSubjects = useMemo(() => {
    const filtered = subjectProgressList.filter(item => {
      if (statusFilter === 'PENDING') return item.remainingTopics > 0;
      if (statusFilter === 'COMPLETED') return item.remainingTopics === 0;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortMode === 'PENDING_FIRST') {
        if (b.remainingTopics !== a.remainingTopics) return b.remainingTopics - a.remainingTopics;
        if (a.percentage !== b.percentage) return a.percentage - b.percentage;
        return a.subject.localeCompare(b.subject);
      }
      if (sortMode === 'HIGHEST_PROGRESS') {
        if (b.percentage !== a.percentage) return b.percentage - a.percentage;
        return b.practicedTopics - a.practicedTopics;
      }
      if (sortMode === 'ALPHA') {
        return a.subject.localeCompare(b.subject);
      }
      // COURSE_ORDER
      const orderA = subjectMeta.get(a.subject.toLowerCase())?.subjectOrder ?? 9999;
      const orderB = subjectMeta.get(b.subject.toLowerCase())?.subjectOrder ?? 9999;
      return orderA - orderB;
    });
  }, [subjectProgressList, statusFilter, sortMode, subjectMeta]);

  // Overall week summary
  const summary = useMemo(() => {
    const totalTopics = weekTopics.length;
    const practicedTopics = weekTopics.filter(t => t.practiced).length;
    const remainingTopics = totalTopics - practicedTopics;
    const percentage = totalTopics > 0 ? Math.round((practicedTopics / totalTopics) * 100) : 0;
    const totalSubjects = subjectProgressList.length;
    const completedSubjects = subjectProgressList.filter(s => s.remainingTopics === 0).length;
    const totalScore = weekTopics.reduce((sum, t) => sum + t.score, 0);
    const totalPracticedQ = weekTopics.reduce((sum, t) => sum + t.total, 0);
    const accuracy = totalPracticedQ > 0 ? Math.round((totalScore / totalPracticedQ) * 100) : 0;

    return {
      totalTopics,
      practicedTopics,
      remainingTopics,
      percentage,
      totalSubjects,
      completedSubjects,
      accuracy,
      totalPracticedQ
    };
  }, [weekTopics, subjectProgressList]);

  // All-time total topics for "Todas" chip
  const allWeeksSummary = useMemo(() => {
    const allTopics = buildTopicsMap(baseFilteredQuestions);
    const total = allTopics.length;
    const practiced = allTopics.filter(t => t.practiced).length;
    return {
      total,
      practiced,
      percentage: total > 0 ? Math.round((practiced / total) * 100) : 0
    };
  }, [baseFilteredQuestions, results, subjectMeta]);

  const currentWeekLabel =
    selectedWeek === 'ALL'
      ? 'Todas las semanas'
      : selectedWeek === 'NONE'
      ? 'Sin semana asignada'
      : selectedWeek
      ? `Semana ${selectedWeek}`
      : 'Sin semanas';

  const handleToggleSubject = (subject: string) => {
    setExpandedSubjects(prev => ({
      ...prev,
      [subject]: !prev[subject]
    }));
  };

  const handleChartBarClick = (subject: string) => {
    setStatusFilter('ALL');
    setExpandedSubjects(prev => ({ ...prev, [subject]: true }));
    setHighlightedSubject(subject);
    setTimeout(() => {
      const el = document.getElementById(`progress-subject-${subject.replace(/\s+/g, '-')}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
    setTimeout(() => {
      setHighlightedSubject(prev => (prev === subject ? null : prev));
    }, 1800);
  };

  // SVG Donut math
  const donutSize = 188;
  const strokeWidth = 18;
  const radius = (donutSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const completedDash = summary.totalTopics > 0 ? (summary.practicedTopics / summary.totalTopics) * circumference : 0;

  return (
    <div id="progress-view-root" className="max-w-6xl mx-auto space-y-6 py-2 sm:py-4 animate-fade-in">
      {/* Header + Filters */}
      <div className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl sm:rounded-3xl p-5 sm:p-7 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="w-10 h-10 rounded-2xl bg-indigo-600/10 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-gray-800 dark:text-gray-100">
                Progreso Semanal
              </h2>
              {selectedProcess && (
                <span className={`text-[10px] font-black px-2.5 py-1 rounded-full uppercase tracking-wider border ${getProcessBadgeStyle(selectedProcess).bg} ${getProcessBadgeStyle(selectedProcess).text} ${getProcessBadgeStyle(selectedProcess).border}`}>
                  {selectedProcess}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 max-w-xl">
              Elige una semana para revisar rápidamente qué materias ya completaste y qué temas aún te faltan practicar.
            </p>
          </div>

          {/* Process & Area Controls */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 shrink-0">
            <div className="flex flex-col">
              <label htmlFor="progress-process-select" className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400 tracking-widest mb-1">
                Proceso
              </label>
              <select
                id="progress-process-select"
                value={selectedProcess}
                onChange={(e) => setSelectedProcess(e.target.value)}
                className="w-full sm:w-52 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-800 dark:text-gray-100 text-xs font-bold rounded-xl py-2.5 px-3 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="">Todos los procesos ({studyQuestions.length})</option>
                {availableProcesses.map(proc => (
                  <option key={proc.name} value={proc.name}>
                    {proc.name} ({proc.count})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col">
              <label className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400 tracking-widest mb-1">
                Área
              </label>
              <div className="inline-flex bg-gray-100 dark:bg-slate-800 p-1 rounded-xl border border-gray-200/70 dark:border-slate-700/70">
                {(['ALL', 'Biomédicas', 'Ingenierías', 'Sociales'] as const).map(area => {
                  const isActive = areaFilter === area;
                  const shortLabel = area === 'ALL' ? 'Todas' : area === 'Biomédicas' ? 'Bioméd.' : area === 'Ingenierías' ? 'Ing.' : 'Soc.';
                  return (
                    <button
                      key={area}
                      type="button"
                      onClick={() => setAreaFilter(area)}
                      title={area === 'ALL' ? 'Todas las áreas' : area}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                        isActive
                          ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                          : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                      }`}
                    >
                      {shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Week Selector */}
        <div className="mt-6 pt-5 border-t border-gray-100 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-[11px] font-black uppercase tracking-widest text-gray-400 dark:text-gray-500">
              Selecciona una semana
            </span>
            {areaFilter !== selectedArea && areaFilter === 'ALL' && (
              <button
                type="button"
                onClick={() => setAreaFilter(selectedArea)}
                className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Filtrar por mi área ({selectedArea})
              </button>
            )}
          </div>

          {availableWeeks.length === 0 ? (
            <div className="text-center py-8 bg-gray-50 dark:bg-slate-800/50 rounded-2xl border border-dashed border-gray-200 dark:border-slate-700">
              <AlertCircle className="w-8 h-8 text-gray-400 mx-auto mb-2" />
              <p className="text-sm font-bold text-gray-600 dark:text-gray-300">
                No hay preguntas para los filtros seleccionados
              </p>
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                Prueba cambiando el proceso o seleccionando "Todas" en el filtro de área.
              </p>
            </div>
          ) : (
            <div className="flex gap-2.5 overflow-x-auto pb-2 [scrollbar-width:thin]">
              {availableWeeks.map(w => {
                const isSelected = selectedWeek === w.key;
                const isDone = w.totalTopics > 0 && w.practicedTopics === w.totalTopics;
                return (
                  <button
                    key={w.key}
                    type="button"
                    onClick={() => setSelectedWeek(w.key)}
                    className={`group shrink-0 min-w-[116px] rounded-2xl p-3 border-2 text-left transition-all relative overflow-hidden ${
                      isSelected
                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg shadow-indigo-500/20'
                        : 'bg-gray-50 dark:bg-slate-800/70 border-gray-200/80 dark:border-slate-700/80 text-gray-800 dark:text-gray-100 hover:border-indigo-300 dark:hover:border-indigo-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black whitespace-nowrap">{w.label}</span>
                      {isDone && (
                        <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-emerald-300' : 'text-emerald-500'}`} />
                      )}
                    </div>
                    <div className={`text-[11px] font-bold font-mono mt-1 ${isSelected ? 'text-indigo-100' : 'text-gray-500 dark:text-gray-400'}`}>
                      {w.practicedTopics}/{w.totalTopics} temas
                    </div>
                    <div className={`h-1.5 rounded-full mt-2 overflow-hidden ${isSelected ? 'bg-indigo-800/70' : 'bg-gray-200 dark:bg-slate-700'}`}>
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isDone
                            ? isSelected ? 'bg-emerald-300' : 'bg-emerald-500'
                            : isSelected ? 'bg-white' : 'bg-indigo-500'
                        }`}
                        style={{ width: `${w.percentage}%` }}
                      />
                    </div>
                  </button>
                );
              })}

              {/* All weeks combined button */}
              <button
                type="button"
                onClick={() => setSelectedWeek('ALL')}
                className={`shrink-0 min-w-[116px] rounded-2xl p-3 border-2 text-left transition-all ${
                  selectedWeek === 'ALL'
                    ? 'bg-slate-900 dark:bg-indigo-600 border-slate-900 dark:border-indigo-600 text-white shadow-lg'
                    : 'bg-white dark:bg-slate-800/40 border-dashed border-gray-300 dark:border-slate-700 text-gray-700 dark:text-gray-200 hover:border-indigo-400'
                }`}
              >
                <span className="text-xs font-black whitespace-nowrap">Todas</span>
                <div className={`text-[11px] font-bold font-mono mt-1 ${selectedWeek === 'ALL' ? 'text-slate-200' : 'text-gray-500 dark:text-gray-400'}`}>
                  {allWeeksSummary.practiced}/{allWeeksSummary.total} temas
                </div>
                <div className={`h-1.5 rounded-full mt-2 overflow-hidden ${selectedWeek === 'ALL' ? 'bg-white/25' : 'bg-gray-200 dark:bg-slate-700'}`}>
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${selectedWeek === 'ALL' ? 'bg-emerald-400' : 'bg-indigo-500'}`}
                    style={{ width: `${allWeeksSummary.percentage}%` }}
                  />
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Content when there is data for the selected week */}
      {availableWeeks.length > 0 && (
        <>
          {/* Summary KPIs + Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Donut Chart Card */}
            <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl sm:rounded-3xl p-6 shadow-lg flex flex-col items-center justify-between">
              <div className="w-full flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-black text-gray-800 dark:text-gray-100 uppercase tracking-wide">
                    Resumen • {currentWeekLabel}
                  </h3>
                  <p className="text-xs text-gray-400 dark:text-gray-500">Temas completados vs pendientes</p>
                </div>
                <span className={`text-[11px] font-black px-2.5 py-1 rounded-full ${
                  summary.totalTopics > 0 && summary.remainingTopics === 0
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : summary.practicedTopics > 0
                    ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'bg-gray-100 text-gray-600 dark:bg-slate-800 dark:text-gray-400'
                }`}>
                  {summary.remainingTopics === 0 && summary.totalTopics > 0 ? '¡Completa!' : `${summary.remainingTopics} pend.`}
                </span>
              </div>

              {/* SVG Donut */}
              <div className="relative flex items-center justify-center my-2">
                <svg width={donutSize} height={donutSize} className="-rotate-90">
                  <circle
                    cx={donutSize / 2}
                    cy={donutSize / 2}
                    r={radius}
                    fill="transparent"
                    stroke="currentColor"
                    strokeWidth={strokeWidth}
                    className="text-gray-100 dark:text-slate-800"
                  />
                  <circle
                    cx={donutSize / 2}
                    cy={donutSize / 2}
                    r={radius}
                    fill="transparent"
                    stroke="url(#progressDonutGradient)"
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeDasharray={`${completedDash} ${circumference}`}
                    className="transition-all duration-700 ease-out"
                  />
                  <defs>
                    <linearGradient id="progressDonutGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor={summary.percentage === 100 ? '#10b981' : '#6366f1'} />
                      <stop offset="100%" stopColor={summary.percentage === 100 ? '#34d399' : '#10b981'} />
                    </linearGradient>
                  </defs>
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-4xl font-black tracking-tight text-gray-900 dark:text-white font-mono">
                    {summary.percentage}%
                  </span>
                  <span className="text-xs font-bold text-gray-500 dark:text-gray-400 mt-0.5">
                    {summary.practicedTopics} de {summary.totalTopics} temas
                  </span>
                </div>
              </div>

              {/* Compact Legend Metrics */}
              <div className="w-full grid grid-cols-3 gap-2 pt-4 mt-2 border-t border-gray-100 dark:border-slate-800 text-center">
                <div className="bg-emerald-50/70 dark:bg-emerald-950/30 rounded-xl p-2">
                  <div className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono">
                    {summary.practicedTopics}
                  </div>
                  <div className="text-[10px] font-bold text-emerald-700/80 dark:text-emerald-300/80 uppercase">Hechos</div>
                </div>
                <div className="bg-amber-50/70 dark:bg-amber-950/30 rounded-xl p-2">
                  <div className="text-base font-black text-amber-600 dark:text-amber-400 font-mono">
                    {summary.remainingTopics}
                  </div>
                  <div className="text-[10px] font-bold text-amber-700/80 dark:text-amber-300/80 uppercase">Faltan</div>
                </div>
                <div className="bg-indigo-50/70 dark:bg-indigo-950/30 rounded-xl p-2">
                  <div className="text-base font-black text-indigo-600 dark:text-indigo-400 font-mono">
                    {summary.totalPracticedQ > 0 ? `${summary.accuracy}%` : '—'}
                  </div>
                  <div className="text-[10px] font-bold text-indigo-700/80 dark:text-indigo-300/80 uppercase">Acierto</div>
                </div>
              </div>

              <div className="w-full flex items-center justify-between text-[11px] font-semibold text-gray-500 dark:text-gray-400 mt-3 px-1">
                <span className="flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-indigo-500" />
                  Materias completas
                </span>
                <span className="font-mono font-black text-gray-800 dark:text-gray-100">
                  {summary.completedSubjects}/{summary.totalSubjects}
                </span>
              </div>
            </div>

            {/* Horizontal Bar Chart Card */}
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl sm:rounded-3xl p-5 sm:p-6 shadow-lg flex flex-col">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-sm font-black text-gray-800 dark:text-gray-100 uppercase tracking-wide flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-indigo-500" />
                    Avance gráfico por {chartScope === 'SUBJECT' ? 'materia' : 'curso'}
                  </h3>
                  <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                    {chartScope === 'SUBJECT'
                      ? 'Haz clic en una barra para abrir los temas de esa materia.'
                      : 'Vista agrupada por bloque académico en esta semana.'}
                  </p>
                </div>

                <div className="inline-flex bg-gray-100 dark:bg-slate-800 p-1 rounded-xl border border-gray-200/70 dark:border-slate-700/70 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setChartScope('SUBJECT')}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1 ${
                      chartScope === 'SUBJECT'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                        : 'text-gray-500 dark:text-gray-400'
                    }`}
                  >
                    <BarChart3 className="w-3 h-3" />
                    Materias
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartScope('COURSE')}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1 ${
                      chartScope === 'COURSE'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                        : 'text-gray-500 dark:text-gray-400'
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    Cursos
                  </button>
                </div>
              </div>

              {/* Chart Bars */}
              <div className="space-y-3 overflow-y-auto max-h-[340px] pr-1 [scrollbar-width:thin] flex-1">
                {chartScope === 'SUBJECT' ? (
                  [...subjectProgressList]
                    .sort((a, b) => {
                      if (b.remainingTopics !== a.remainingTopics) return b.remainingTopics - a.remainingTopics;
                      return a.percentage - b.percentage;
                    })
                    .map(item => {
                      const accent = COURSE_ACCENT_STYLES[item.course] || DEFAULT_ACCENT;
                      const isComplete = item.remainingTopics === 0;
                      return (
                        <button
                          key={item.subject}
                          type="button"
                          onClick={() => handleChartBarClick(item.subject)}
                          className="w-full text-left group rounded-xl p-2 -mx-1 hover:bg-gray-50 dark:hover:bg-slate-800/70 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${accent.dot}`} />
                              <span className="font-bold text-gray-800 dark:text-gray-100 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                                {item.subject}
                              </span>
                              <span className="hidden sm:inline text-[10px] font-semibold text-gray-400 dark:text-gray-500">
                                {item.course}
                              </span>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0 font-mono">
                              <span className={`text-xs font-black ${
                                isComplete
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : item.practicedTopics > 0
                                  ? 'text-indigo-600 dark:text-indigo-400'
                                  : 'text-rose-500 dark:text-rose-400'
                              }`}>
                                {item.practicedTopics}/{item.totalTopics}
                              </span>
                              <span className="text-[11px] font-bold text-gray-400 dark:text-gray-500 w-9 text-right">
                                {item.percentage}%
                              </span>
                            </div>
                          </div>
                          <div className="w-full h-3 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                            <div
                              className={`h-full rounded-full transition-all duration-700 ease-out ${
                                isComplete
                                  ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                                  : item.practicedTopics > 0
                                  ? 'bg-gradient-to-r from-indigo-500 to-blue-400'
                                  : 'bg-rose-400/40'
                              }`}
                              style={{ width: `${Math.max(item.percentage, item.practicedTopics === 0 ? 0 : 4)}%` }}
                            />
                          </div>
                        </button>
                      );
                    })
                ) : (
                  courseProgressList.map(c => {
                    const isComplete = c.remainingTopics === 0;
                    return (
                      <div key={c.course} className="rounded-xl p-2.5 bg-gray-50/70 dark:bg-slate-800/40 border border-gray-100 dark:border-slate-800">
                        <div className="flex items-center justify-between gap-2 text-xs mb-2">
                          <div className="flex items-center gap-2">
                            <span className={`w-3 h-3 rounded-full ${c.color}`} />
                            <span className="font-black text-gray-800 dark:text-gray-100">{c.course}</span>
                            <span className="text-[10px] font-bold text-gray-400 dark:text-gray-500">
                              ({c.completedSubjectsCount}/{c.subjectsCount} materias listas)
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 font-mono">
                            <span className={`font-black ${isComplete ? 'text-emerald-600 dark:text-emerald-400' : 'text-indigo-600 dark:text-indigo-400'}`}>
                              {c.practicedTopics}/{c.totalTopics}
                            </span>
                            <span className="text-[11px] font-bold text-gray-400 w-9 text-right">
                              {c.percentage}%
                            </span>
                          </div>
                        </div>
                        <div className="w-full h-3.5 bg-gray-200/80 dark:bg-slate-700/70 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-700 ease-out ${isComplete ? 'bg-emerald-500' : c.color}`}
                            style={{ width: `${c.percentage}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center gap-4 pt-3 mt-3 border-t border-gray-100 dark:border-slate-800 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  Completada
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                  En progreso
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-gray-200 dark:bg-slate-700" />
                  Pendiente (0 temas)
                </span>
              </div>
            </div>
          </div>

          {/* Subject Checklist Section */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
              {/* Status filter tabs */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <Filter className="w-4 h-4 text-gray-400 mr-1 hidden sm:block" />
                {([
                  { id: 'ALL', label: `Todas (${subjectProgressList.length})` },
                  { id: 'PENDING', label: `Faltan (${subjectProgressList.filter(s => s.remainingTopics > 0).length})` },
                  { id: 'COMPLETED', label: `Completadas (${subjectProgressList.filter(s => s.remainingTopics === 0).length})` }
                ] as { id: StatusFilter; label: string }[]).map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      statusFilter === tab.id
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Sort dropdown */}
              <div className="flex items-center gap-2 self-start sm:self-auto">
                <span className="text-[11px] font-bold text-gray-400 dark:text-gray-500">Ordenar:</span>
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  className="bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-700 dark:text-gray-200 text-xs font-bold rounded-xl py-1.5 px-2.5 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="PENDING_FIRST">Faltan primero</option>
                  <option value="COURSE_ORDER">Por curso</option>
                  <option value="HIGHEST_PROGRESS">Mayor avance</option>
                  <option value="ALPHA">Alfabético (A-Z)</option>
                </select>
              </div>
            </div>

            {displayedSubjects.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl p-10 text-center shadow-sm">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                <p className="text-base font-black text-gray-800 dark:text-gray-100">
                  {statusFilter === 'PENDING'
                    ? `¡Ya practicaste todas las materias de ${currentWeekLabel}!`
                    : 'Aún no hay materias en esta categoría'}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  {statusFilter === 'PENDING'
                    ? 'Buen trabajo. Puedes repasar los temas o pasar a la siguiente semana.'
                    : 'Cambia el filtro a "Todas" para ver el listado completo.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {displayedSubjects.map(item => {
                  const isExpanded = Boolean(expandedSubjects[item.subject]);
                  const isComplete = item.remainingTopics === 0;
                  const isNotStarted = item.practicedTopics === 0;
                  const accent = COURSE_ACCENT_STYLES[item.course] || DEFAULT_ACCENT;
                  const isHighlighted = highlightedSubject === item.subject;

                  return (
                    <div
                      key={item.subject}
                      id={`progress-subject-${item.subject.replace(/\s+/g, '-')}`}
                      className={`bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 border-l-4 ${accent.border} rounded-2xl shadow-md transition-all overflow-hidden ${
                        isHighlighted ? 'ring-2 ring-indigo-500 shadow-indigo-500/20' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleSubject(item.subject)}
                        className="w-full p-4 sm:p-5 text-left hover:bg-gray-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border ${accent.badge}`}>
                                {item.course}
                              </span>
                              {isComplete ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-600 dark:text-emerald-400">
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Completa
                                </span>
                              ) : isNotStarted ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-black text-rose-500 dark:text-rose-400">
                                  <AlertCircle className="w-3.5 h-3.5" /> Sin empezar
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-black text-amber-600 dark:text-amber-400">
                                  <Clock className="w-3.5 h-3.5" /> Falta {item.remainingTopics}
                                </span>
                              )}
                            </div>
                            <h4 className="text-lg font-black text-gray-800 dark:text-gray-100 mt-1.5 truncate">
                              {item.subject}
                            </h4>
                            <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400 mt-0.5">
                              {item.questionCount} preguntas en {item.totalTopics} {item.totalTopics === 1 ? 'tema' : 'temas'}
                              {item.practicedQuestions > 0 && ` • Acierto ${item.accuracy}%`}
                            </p>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <div className="text-right">
                              <div className={`text-xl font-black font-mono leading-none ${
                                isComplete
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : isNotStarted
                                  ? 'text-rose-500 dark:text-rose-400'
                                  : 'text-indigo-600 dark:text-indigo-400'
                              }`}>
                                {item.practicedTopics}/{item.totalTopics}
                              </div>
                              <div className="text-[10px] font-bold text-gray-400 dark:text-gray-500 mt-1">
                                {item.percentage}%
                              </div>
                            </div>
                            <div className="p-1.5 rounded-lg bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-gray-400">
                              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                            </div>
                          </div>
                        </div>

                        {/* Progress bar */}
                        <div className="w-full h-2.5 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden mt-3.5">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              isComplete
                                ? 'bg-emerald-500'
                                : isNotStarted
                                ? 'bg-rose-300 dark:bg-rose-900/50'
                                : 'bg-indigo-500'
                            }`}
                            style={{ width: `${item.percentage}%` }}
                          />
                        </div>
                      </button>

                      {/* Expanded Topics List */}
                      {isExpanded && (
                        <div className="border-t border-gray-100 dark:border-slate-800 bg-gray-50/60 dark:bg-slate-950/40 p-3 sm:p-4 space-y-2">
                          {item.topics.map(t => (
                            <div
                              key={t.key}
                              className="flex items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-xl px-3 py-2.5"
                            >
                              <div className="flex items-start gap-2.5 min-w-0">
                                {t.practiced ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                                ) : (
                                  <Circle className="w-4 h-4 text-gray-300 dark:text-slate-600 shrink-0 mt-0.5" />
                                )}
                                <div className="min-w-0">
                                  <div className={`text-xs font-bold leading-snug break-words ${
                                    t.practiced
                                      ? 'text-gray-700 dark:text-gray-200'
                                      : 'text-gray-900 dark:text-white'
                                  }`}>
                                    {t.topic}
                                  </div>
                                  <div className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                                    <span>{t.questionCount} preg.</span>
                                    {t.practiced ? (
                                      <span className={t.accuracy >= 70 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                                        {t.score}/{t.total} ({t.accuracy}%)
                                      </span>
                                    ) : (
                                      <span className="text-rose-500 dark:text-rose-400">Pendiente</span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => onPracticeTopic(item.course, item.subject, t.topic, selectedProcess || undefined)}
                                className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all active:scale-95 ${
                                  t.practiced
                                    ? 'bg-gray-100 hover:bg-gray-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-gray-700 dark:text-gray-200'
                                    : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'
                                }`}
                              >
                                {t.practiced ? (
                                  <>
                                    <RotateCcw className="w-3 h-3" />
                                    Repasar
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-3 h-3 fill-current" />
                                    Practicar
                                  </>
                                )}
                              </button>
                            </div>
                          ))}

                          <div className="pt-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => onOpenSubject(item.course, item.subject, selectedProcess || undefined)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline px-2 py-1"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              Ver todos los temas de {item.subject}
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default ProgressView;
