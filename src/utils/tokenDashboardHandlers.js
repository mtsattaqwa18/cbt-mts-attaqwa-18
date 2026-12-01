// Contoh Integrasi Handler di GuruDashboard.js / AdminDashboard.js dan SiswaDashboard.js
import { generateExamToken, normalizeToken } from '../utils/tokenUtils';

// ==========================================
// 1. HANDLER DI GURU / ADMIN DASHBOARD
// ==========================================

/**
 * Mengacak ulang token pada jadwal tertentu dan menyimpannya ke Firebase
 */
export const createAdminTokenHandlers = ({ examsList, setExamsList, syncToFirebase, showToast }) => {
  const handleRegenerateExamToken = (examId) => {
    const newToken = generateExamToken(6);
    const updatedExams = examsList.map((exam) =>
      exam.id === examId
        ? {
            ...exam,
            token: newToken,
            requireToken: exam.requireToken ?? true,
          }
        : exam
    );

    setExamsList(updatedExams);
    syncToFirebase('examsList', updatedExams);
    if (showToast) showToast(`Token baru dibuat: ${newToken}`, 'info');
  };

  const handleManualTokenChange = (examId, rawValue) => {
    const formattedValue = String(rawValue || '').toUpperCase().replace(/\s+/g, '');
    const updatedExams = examsList.map((exam) =>
      exam.id === examId ? { ...exam, token: formattedValue } : exam
    );

    setExamsList(updatedExams);
    syncToFirebase('examsList', updatedExams);
  };

  const handleToggleRequireToken = (examId) => {
    const updatedExams = examsList.map((exam) => {
      if (exam.id !== examId) return exam;
      const nextRequire = !(exam.requireToken ?? false);
      const nextToken = nextRequire && !exam.token ? generateExamToken(6) : exam.token;
      return {
        ...exam,
        requireToken: nextRequire,
        token: nextToken,
      };
    });

    setExamsList(updatedExams);
    syncToFirebase('examsList', updatedExams);
  };

  return {
    handleRegenerateExamToken,
    handleManualTokenChange,
    handleToggleRequireToken,
  };
};

// ==========================================
// 2. HANDLER DI SISWA DASHBOARD
// ==========================================

/**
 * Mengecek apakah jadwal mewajibkan token sebelum memanggil onStartExam(exam)
 */
export const handleStartExamWithTokenCheck = (exam, { setPendingTokenExam, onStartExam }) => {
  const needsToken = Boolean(exam.requireToken) && Boolean(normalizeToken(exam.token));

  if (!needsToken) {
    setPendingTokenExam(null);
    onStartExam(exam);
    return;
  }

  setPendingTokenExam(exam);
};
