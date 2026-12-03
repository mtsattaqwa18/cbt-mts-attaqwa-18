// src/App.js
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ref, onValue, set } from 'firebase/database';
import { db } from './firebase';
import Login from './components/Login';
import GuruDashboard from './components/GuruDashboard';
import SiswaDashboard from './components/SiswaDashboard';
import Ujian from './components/Ujian';
import Toast from './components/Toast';
import ExamDetail from './components/ExamDetail';
import AdminDashboard from './components/AdminDashboard';
import './App.css';

// --- KONSTANTA SESI LOKAL PERANGKAT ---
const LOCAL_STORAGE_KEY_USER = 'ujianOnline_currentUser';
const LOCAL_STORAGE_KEY_THEME = 'ujianOnline_theme';
const LOCAL_STORAGE_KEY_PENDING_RESULTS = 'ujianOnline_pendingResults';
const TOAST_TIMEOUT = 5000;

export const generateExamToken = (length = 6) => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let token = '';
    for (let i = 0; i < length; i++) {
        token += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return token.toUpperCase();
};

const mockUsers = [
    { id: 0, name: 'Super Admin', username: 'admin', role: 'admin', password: 'admin' },
    { id: 1, name: 'RIDHAN FAUZI,S.Th.i', username: 'guru', role: 'guru', password: 'guru' },
    { id: 2, name: 'DELLA ANA PUSPITASARI', username: 'siswa', role: 'siswa', grade: 7, password: 'siswa' },
    { id: 3, name: 'Joko Widodo', username: 'siswa2', role: 'siswa', grade: 7, password: 'siswa2' },
];

const initialExamsList = [
    {
        id: 101,
        name: "Ulangan Harian Fikih Bab 1",
        subject: "Fikih",
        grade: 7,
        totalQuestions: 1,
        timeLimit: 300,
        kkm: 75,
        shuffleQuestions: true,
        shuffleOptions: true,
        requireToken: false,
        examToken: null,
        isActive: true,
    },
    {
        id: 102,
        name: "Ujian SKI Mid",
        subject: "Sejarah Kebudayaan Islam (SKI)",
        grade: 8,
        totalQuestions: 1,
        timeLimit: 600,
        kkm: 75,
        shuffleQuestions: false,
        shuffleOptions: false,
        requireToken: false,
        examToken: null,
        isActive: true,
    },
];

const initialCompletedExams = [
    {
        examId: 101,
        name: "Ulangan Harian Fikih Bab 1",
        studentName: 'Siti Aminah',
        subject: "Fikih",
        grade: 7,
        score: 95,
        violationCount: 0,
        date: '2026-10-25 10:00:00',
        answers: { 1: 'B' },
    },
];

const initialBankSoal = [
    {
        id: 1,
        text: "Dasar hukum penyembelihan dalam Islam adalah...",
        imageUrl: "",
        options: ['Wajib', 'Sunah', 'Makruh', 'Mubah'],
        key: 'B',
        weight: 10,
        subject: "Fikih",
        grade: 7,
    },
    {
        id: 2,
        text: "Khalifah pertama setelah wafatnya Rasulullah SAW adalah...",
        imageUrl: "",
        options: ['Abu Bakar Ash-Shiddiq', 'Umar bin Khattab', 'Utsman bin Affan', 'Ali bin Abi Thalib'],
        key: 'A',
        weight: 15,
        subject: "Sejarah Kebudayaan Islam (SKI)",
        grade: 8,
    },
    {
        id: 3,
        text: "Hasil dari 2 + 2 adalah...",
        imageUrl: "",
        options: ['3', '4', '5', '6'],
        key: 'B',
        weight: 5,
        subject: "Matematika",
        grade: 7,
    },
];

const initialAssignments = [
    { id: 1, subject: 'Fikih', grade: 7, teacherId: 1 },
    { id: 2, subject: 'Sejarah Kebudayaan Islam (SKI)', grade: 8, teacherId: 1 },
];

const loadLocalSession = (key, fallback) => {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        return parsed !== null ? parsed : fallback;
    } catch (err) {
        return fallback;
    }
};

const migrateSubjectName = (sub) => {
    if (sub === 'Fiqih') return 'Fikih';
    if (sub === 'Sejarah Islam') return 'Sejarah Kebudayaan Islam (SKI)';
    return sub;
};

const normalizeBankSoal = (list) => {
    if (!Array.isArray(list)) return [];
    const seenIds = new Set();
    return list.filter(Boolean).map((q, idx) => {
        let safeId = Math.floor(Number(q.id)) || Date.now() + idx;
        while (seenIds.has(safeId)) {
            safeId += 1;
        }
        seenIds.add(safeId);

        return {
            ...q,
            id: safeId,
            imageUrl: q.imageUrl || '',
            subject: migrateSubjectName(q.subject),
            options: Array.isArray(q.options)
                ? q.options
                : ['A', 'B', 'C', 'D'].map(k => (q.options && q.options[k]) || ''),
        };
    });
};

const normalizeExamsList = (list) => {
    if (!Array.isArray(list)) return [];
    return list.filter(Boolean).map(e => {
        const requireToken = Boolean(e.requireToken);
        const rawToken = String(e.examToken || e.token || '').trim().toUpperCase();
        const normalizedToken = requireToken
            ? (rawToken || generateExamToken())
            : (rawToken || null);
        return {
            ...e,
            subject: migrateSubjectName(e.subject),
            kkm: Math.max(70, Number(e.kkm) || 75),
            shuffleQuestions: Boolean(e.shuffleQuestions),
            shuffleOptions: Boolean(e.shuffleOptions),
            requireToken,
            examToken: normalizedToken,
            token: normalizedToken,
            isActive: e.isActive !== undefined ? Boolean(e.isActive) : true,
        };
    });
};

const normalizeCompletedItem = (item) => {
    if (!item || typeof item !== 'object') return null;
    const rawAnswers = item.answers && typeof item.answers === 'object' ? item.answers : {};
    const safeAnswers = {};
    Object.entries(rawAnswers).forEach(([qId, val]) => {
        const cleanKey = String(Math.floor(Number(qId)) || qId).replace(/[.#$/[\]]/g, '_');
        safeAnswers[cleanKey] = val;
    });

    const parsedScore = Number(item.score);
    const parsedViolations = Number(item.violationCount);

    return {
        ...item,
        examId: item.examId,
        name: item.name || 'Asesmen',
        studentId: item.studentId ?? null,
        studentUsername: item.studentUsername ? String(item.studentUsername).trim().toLowerCase() : null,
        studentName: String(item.studentName || '').trim(),
        subject: migrateSubjectName(item.subject || ''),
        grade: Number(item.grade) || 0,
        score: Number.isFinite(parsedScore) ? parsedScore : 0,
        violationCount: Number.isFinite(parsedViolations) ? parsedViolations : 0,
        date: item.date || new Date().toLocaleString('id-ID'),
        answers: safeAnswers,
    };
};

const getStudentResultKey = (examId, studentName, studentUsername = null) => {
    const identity = studentUsername
        ? String(studentUsername).trim().toLowerCase()
        : String(studentName || '').trim().toLowerCase();
    return `${String(examId ?? '').trim()}__${identity}`;
};

const mergeCompletedExams = (existingList, incomingList, deletedKeysSet = null) => {
    const map = new Map();
    const deleted = deletedKeysSet || new Set();

    const putItem = (raw) => {
        const item = normalizeCompletedItem(raw);
        if (!item || !item.studentName) return;
        const key = getStudentResultKey(item.examId, item.studentName, item.studentUsername);
        const legacyKey = getStudentResultKey(item.examId, item.studentName);
        if (deleted.has(key) || deleted.has(legacyKey)) return;

        const prev = map.get(key);
        if (!prev) {
            map.set(key, item);
        } else {
            const prevHasAnswers = Object.keys(prev.answers || {}).length > 0;
            const nextHasAnswers = Object.keys(item.answers || {}).length > 0;
            if (!prevHasAnswers && nextHasAnswers) {
                map.set(key, item);
            } else if (prev.score === 0 && item.score > 0) {
                map.set(key, item);
            } else {
                map.set(key, { ...prev, ...item });
            }
        }
    };

    (Array.isArray(existingList) ? existingList : []).forEach(putItem);
    (Array.isArray(incomingList) ? incomingList : []).forEach(putItem);
    return Array.from(map.values());
};

const clearExamSessionStorageByExamId = (examId) => {
    try {
        const targetId = String(examId ?? '');
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith(`cbt_exam_session_${targetId}_`)) {
                keysToRemove.push(k);
            }
        }
        keysToRemove.forEach(k => localStorage.removeItem(k));
    } catch (err) {
        // Abaikan error storage
    }
};

function App() {
    const [currentUser, setCurrentUser] = useState(() => loadLocalSession(LOCAL_STORAGE_KEY_USER, null));
    const [theme, setTheme] = useState(() => localStorage.getItem(LOCAL_STORAGE_KEY_THEME) || 'light');

    // State Tersinkronisasi dengan Firebase Realtime Database
    const [examsList, setExamsList] = useState([]);
    const [completedExams, setCompletedExams] = useState(() =>
        loadLocalSession(LOCAL_STORAGE_KEY_PENDING_RESULTS, [])
    );
    const [bankSoal, setBankSoal] = useState([]);
    const [allUsers, setAllUsers] = useState([]);
    const [subjectAssignments, setSubjectAssignments] = useState([]);
    const [isDbLoading, setIsDbLoading] = useState(true);

    const [activeExam, setActiveExam] = useState(null);
    const [examResults, setExamResults] = useState(null);
    const [selectedExamResult, setSelectedExamResult] = useState(null);

    const [toastState, setToastState] = useState({
        message: '',
        type: 'info',
        isVisible: false,
    });
    const toastTimerRef = useRef(null);

    const recentlyResetKeysRef = useRef(new Set());
    const resetTimersRef = useRef(new Map());

    const completedExamsRef = useRef(completedExams);
    useEffect(() => {
        completedExamsRef.current = completedExams;
    }, [completedExams]);

    const currentUserRef = useRef(currentUser);
    useEffect(() => {
        currentUserRef.current = currentUser;
    }, [currentUser]);

    const activeExamRef = useRef(activeExam);
    useEffect(() => {
        activeExamRef.current = activeExam;
    }, [activeExam]);

    useEffect(() => {
        const timersMap = resetTimersRef.current;
        return () => {
            timersMap.forEach(timerId => clearTimeout(timerId));
            timersMap.clear();
        };
    }, []);

    const markKeysAsDeletedTemporarily = useCallback((keys) => {
        keys.forEach((key) => {
            if (!key) return;
            recentlyResetKeysRef.current.add(key);
            const prevTimer = resetTimersRef.current.get(key);
            if (prevTimer) clearTimeout(prevTimer);

            const timerId = setTimeout(() => {
                recentlyResetKeysRef.current.delete(key);
                resetTimersRef.current.delete(key);
            }, 15000);
            resetTimersRef.current.set(key, timerId);
        });
    }, []);

    const clearDeletedKeysMark = useCallback((keys) => {
        keys.forEach((key) => {
            recentlyResetKeysRef.current.delete(key);
            const prevTimer = resetTimersRef.current.get(key);
            if (prevTimer) {
                clearTimeout(prevTimer);
                resetTimersRef.current.delete(key);
            }
        });
    }, []);

    const syncToFirebase = useCallback((path, data) => {
        return set(ref(db, `cbt_data/${path}`), data).catch(err => {
            console.error(`Gagal menyimpan ${path} ke Firebase:`, err);
            throw err;
        });
    }, []);

    useEffect(() => {
        try {
            const cbtRef = ref(db, 'cbt_data');

            const unsubscribe = onValue(
                cbtRef,
                (snapshot) => {
                    const val = snapshot.val();

                    if (!val) {
                        const seedData = {
                            users: mockUsers,
                            examsList: initialExamsList,
                            completedExams: initialCompletedExams,
                            bankSoal: initialBankSoal,
                            subjectAssignments: initialAssignments,
                        };
                        set(cbtRef, seedData).catch(console.error);
                        setAllUsers(mockUsers);
                        setExamsList(initialExamsList);
                        setCompletedExams(initialCompletedExams);
                        setBankSoal(initialBankSoal);
                        setSubjectAssignments(initialAssignments);
                    } else {
                        const loadedUsers = Array.isArray(val.users)
                            ? val.users.filter(Boolean)
                            : val.users
                            ? Object.values(val.users)
                            : mockUsers;

                        const loadedExams = Array.isArray(val.examsList)
                            ? val.examsList
                            : val.examsList
                            ? Object.values(val.examsList)
                            : [];

                        const loadedCompleted = Array.isArray(val.completedExams)
                            ? val.completedExams
                            : val.completedExams
                            ? Object.values(val.completedExams)
                            : [];

                        const loadedSoal = Array.isArray(val.bankSoal)
                            ? val.bankSoal
                            : val.bankSoal
                            ? Object.values(val.bankSoal)
                            : [];

                        const loadedAssignments = Array.isArray(val.subjectAssignments)
                            ? val.subjectAssignments.filter(Boolean)
                            : val.subjectAssignments
                            ? Object.values(val.subjectAssignments)
                            : [];

                        setAllUsers(loadedUsers);
                        setExamsList(normalizeExamsList(loadedExams));
                        setBankSoal(normalizeBankSoal(loadedSoal));
                        setSubjectAssignments(loadedAssignments);

                        const deletedSet = recentlyResetKeysRef.current;
                        const pendingLocal = loadLocalSession(LOCAL_STORAGE_KEY_PENDING_RESULTS, []);

                        const sanitizedServerCompleted = loadedCompleted.filter((item) => {
                            if (!item) return false;
                            const k = getStudentResultKey(item.examId, item.studentName, item.studentUsername);
                            const legacyK = getStudentResultKey(item.examId, item.studentName);
                            return !deletedSet.has(k) && !deletedSet.has(legacyK);
                        });

                        setCompletedExams(prev => {
                            const combinedLocal = mergeCompletedExams(prev, pendingLocal, deletedSet);
                            const filteredPrev = combinedLocal.filter((item) => {
                                const k = getStudentResultKey(item.examId, item.studentName, item.studentUsername);
                                const legacyK = getStudentResultKey(item.examId, item.studentName);
                                return !deletedSet.has(k) && !deletedSet.has(legacyK);
                            });
                            const merged = mergeCompletedExams(filteredPrev, sanitizedServerCompleted, deletedSet);

                            // Jika ada hasil ujian tertunda di localStorage yang belum ada di server, kirim ulang otomatis
                            if (pendingLocal.length > 0 && merged.length > sanitizedServerCompleted.length) {
                                syncToFirebase('completedExams', merged)
                                    .then(() => localStorage.removeItem(LOCAL_STORAGE_KEY_PENDING_RESULTS))
                                    .catch(() => {});
                            } else if (pendingLocal.length > 0) {
                                localStorage.removeItem(LOCAL_STORAGE_KEY_PENDING_RESULTS);
                            }

                            return merged;
                        });
                    }

                    setIsDbLoading(false);
                },
                (error) => {
                    console.error('Firebase connection error:', error);
                    setAllUsers(mockUsers);
                    setExamsList(initialExamsList);
                    setCompletedExams(prev => (prev.length > 0 ? prev : initialCompletedExams));
                    setBankSoal(initialBankSoal);
                    setSubjectAssignments(initialAssignments);
                    setIsDbLoading(false);
                }
            );

            return () => unsubscribe();
        } catch (err) {
            console.error('Firebase init error:', err);
            setAllUsers(mockUsers);
            setExamsList(initialExamsList);
            setCompletedExams(prev => (prev.length > 0 ? prev : initialCompletedExams));
            setBankSoal(initialBankSoal);
            setSubjectAssignments(initialAssignments);
            setIsDbLoading(false);
        }
    }, [syncToFirebase]);

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem(LOCAL_STORAGE_KEY_THEME, theme);
    }, [theme]);

    const toggleTheme = () => {
        setTheme(prev => (prev === 'light' ? 'dark' : 'light'));
    };

    const showToast = useCallback((message, type = 'info') => {
        if (toastTimerRef.current) {
            clearTimeout(toastTimerRef.current);
        }
        setToastState({ message, type, isVisible: true });

        toastTimerRef.current = setTimeout(() => {
            setToastState(prev => ({ ...prev, isVisible: false }));
        }, TOAST_TIMEOUT);
    }, []);

    const hideToast = useCallback(() => {
        if (toastTimerRef.current) {
            clearTimeout(toastTimerRef.current);
        }
        setToastState(prev => ({ ...prev, isVisible: false }));
    }, []);

    useEffect(() => {
        localStorage.setItem(LOCAL_STORAGE_KEY_USER, JSON.stringify(currentUser));
    }, [currentUser]);

    // --- HANDLER AUTENTIKASI ---
    const handleLogin = (username, password) => {
        const user = allUsers.find(
            u => u.username.toLowerCase() === username.trim().toLowerCase() && u.password === password
        );

        if (user) {
            setCurrentUser(user);
            showToast(`Selamat datang, ${user.name}!`, 'success');
            return true;
        }
        showToast('Login gagal! Username atau Password salah.', 'error');
        return false;
    };

    const handleLogout = () => {
        setCurrentUser(null);
        setActiveExam(null);
        setExamResults(null);
        setSelectedExamResult(null);
        showToast('Anda berhasil logout.', 'info');
    };

    // --- HANDLER ADMIN & BACKUP ---
    const handleUpdateUsers = (updatedUsers) => {
        setAllUsers(updatedUsers);
        syncToFirebase('users', updatedUsers);

        const validTeacherIds = new Set(updatedUsers.filter(u => u.role === 'guru').map(u => Number(u.id)));
        const cleanedAssignments = subjectAssignments.filter(a => validTeacherIds.has(Number(a.teacherId)));
        if (cleanedAssignments.length !== subjectAssignments.length) {
            setSubjectAssignments(cleanedAssignments);
            syncToFirebase('subjectAssignments', cleanedAssignments);
        }
    };

    const handleUpdateQuestions = (newQuestions) => {
        const normalized = normalizeBankSoal(newQuestions);
        setBankSoal(normalized);
        syncToFirebase('bankSoal', normalized);
    };

    const handleUpdateAssignments = (updatedAssignments) => {
        setSubjectAssignments(updatedAssignments);
        syncToFirebase('subjectAssignments', updatedAssignments);
    };

    const handleUpdateExamsList = (updatedExams) => {
        const normalized = normalizeExamsList(updatedExams);
        setExamsList(normalized);
        syncToFirebase('examsList', normalized).catch(() => {});
    };

    const handleRestoreBackup = (backupPayload) => {
        const restoredUsers = Array.isArray(backupPayload.users) ? backupPayload.users : allUsers;
        const restoredExams = normalizeExamsList(backupPayload.examsList || []);
        const restoredCompleted = (Array.isArray(backupPayload.completedExams) ? backupPayload.completedExams : [])
            .map(normalizeCompletedItem)
            .filter(Boolean);
        const restoredSoal = normalizeBankSoal(backupPayload.bankSoal || []);
        const restoredAssignments = Array.isArray(backupPayload.subjectAssignments)
            ? backupPayload.subjectAssignments
            : [];

        // Bersihkan daftar kunci reset sementara sebelum restore
        recentlyResetKeysRef.current.clear();
        resetTimersRef.current.forEach(timerId => clearTimeout(timerId));
        resetTimersRef.current.clear();
        localStorage.removeItem(LOCAL_STORAGE_KEY_PENDING_RESULTS);

        const fullData = {
            users: restoredUsers,
            examsList: restoredExams,
            completedExams: restoredCompleted,
            bankSoal: restoredSoal,
            subjectAssignments: restoredAssignments,
        };

        set(ref(db, 'cbt_data'), fullData)
            .then(() => {
                completedExamsRef.current = restoredCompleted;
                setCompletedExams(restoredCompleted);
                showToast('Seluruh data berhasil dipulihkan ke Firebase!', 'success');
            })
            .catch(() => {
                showToast('Gagal memulihkan data ke Firebase.', 'error');
            });
    };

    // --- HANDLER MANAJEMEN UJIAN (GURU & ADMIN) ---
    const handleAddExam = (examDetails) => {
        const requireToken = Boolean(examDetails.requireToken);
        const generatedToken = requireToken
            ? String(examDetails.examToken || examDetails.token || generateExamToken()).trim().toUpperCase()
            : null;

        const newExam = {
            id: Date.now(),
            name: examDetails.name,
            subject: examDetails.subject,
            grade: Number(examDetails.grade),
            totalQuestions: Number(examDetails.totalQuestions),
            timeLimit: Number(examDetails.timeLimit),
            kkm: Math.max(70, Number(examDetails.kkm) || 75),
            shuffleQuestions: Boolean(examDetails.shuffleQuestions),
            shuffleOptions: Boolean(examDetails.shuffleOptions),
            requireToken,
            examToken: generatedToken,
            token: generatedToken,
            isActive: true,
        };
        const updatedList = [...examsList, newExam];
        setExamsList(updatedList);
        syncToFirebase('examsList', updatedList).catch(() => {});
        showToast(
            requireToken
                ? `Ujian "${newExam.name}" ditambahkan dengan Token: ${generatedToken}.`
                : `Ujian "${newExam.name}" berhasil ditambahkan (KKM: ${newExam.kkm}).`,
            'success'
        );
        return newExam;
    };

    const handleResetExamToken = (examId) => {
        const targetExam = examsList.find(e => e.id === examId);
        if (!targetExam) return;

        const newToken = generateExamToken();
        const updatedList = examsList.map(e =>
            e.id === examId
                ? {
                      ...e,
                      requireToken: true,
                      examToken: newToken,
                      token: newToken,
                  }
                : e
        );
        setExamsList(updatedList);
        syncToFirebase('examsList', updatedList).catch(() => {});
        showToast(`Token ujian "${targetExam.name}" direset menjadi: ${newToken}`, 'info');
    };

    const handleToggleExamStatus = (examId) => {
        const exam = examsList.find(e => e.id === examId);
        if (!exam) return;
        const updatedList = examsList.map(e =>
            e.id === examId ? { ...e, isActive: !e.isActive } : e
        );
        setExamsList(updatedList);
        syncToFirebase('examsList', updatedList).catch(() => {});
        showToast(`Status ujian "${exam.name}" diubah menjadi ${exam.isActive ? 'Non-aktif' : 'Aktif'}.`, 'info');
    };

    const handleDeleteExam = (examIdToDelete) => {
        const examName = examsList.find(e => e.id === examIdToDelete)?.name || 'Ujian';
        const updatedExams = examsList.filter(exam => exam.id !== examIdToDelete);
        const currentCompleted = completedExamsRef.current || completedExams;

        const removedKeys = currentCompleted
            .filter(exam => String(exam.examId) === String(examIdToDelete))
            .flatMap(exam => [
                getStudentResultKey(exam.examId, exam.studentName, exam.studentUsername),
                getStudentResultKey(exam.examId, exam.studentName),
            ]);

        markKeysAsDeletedTemporarily(removedKeys);

        const updatedCompleted = currentCompleted.filter(
            exam => String(exam.examId) !== String(examIdToDelete)
        );

        completedExamsRef.current = updatedCompleted;
        setExamsList(updatedExams);
        setCompletedExams(updatedCompleted);
        clearExamSessionStorageByExamId(examIdToDelete);

        syncToFirebase('examsList', updatedExams).catch(() => {});
        syncToFirebase('completedExams', updatedCompleted).catch(() => {});
        showToast(`Ujian "${examName}" berhasil dihapus beserta semua hasil siswa.`, 'error');
    };

    const handleResetStudentExam = useCallback(async (examId, studentName, studentUsername = null) => {
        const targetStudent = String(studentName || '').trim().toLowerCase();
        const targetUser = studentUsername ? String(studentUsername).trim().toLowerCase() : null;
        const targetKey = getStudentResultKey(examId, studentName, studentUsername);
        const legacyKey = getStudentResultKey(examId, studentName);
        const currentList = completedExamsRef.current || [];

        const isSameStudent = (item) => {
            if (String(item.examId) !== String(examId)) return false;
            if (targetUser && item.studentUsername) {
                return String(item.studentUsername).trim().toLowerCase() === targetUser;
            }
            return String(item.studentName || '').trim().toLowerCase() === targetStudent;
        };

        const matchedKeys = currentList
            .filter(isSameStudent)
            .flatMap(item => [
                getStudentResultKey(item.examId, item.studentName, item.studentUsername),
                getStudentResultKey(item.examId, item.studentName),
            ]);

        const keysToMark = matchedKeys.length > 0 ? matchedKeys : [targetKey, legacyKey];
        markKeysAsDeletedTemporarily(keysToMark);

        const updatedCompleted = currentList.filter(item => !isSameStudent(item));

        completedExamsRef.current = updatedCompleted;
        setCompletedExams(updatedCompleted);
        clearExamSessionStorageByExamId(examId);

        try {
            await syncToFirebase('completedExams', updatedCompleted);
            showToast(
                `Status ujian milik ${studentName} berhasil direset. Siswa dapat mengerjakan ulang.`,
                'info'
            );
        } catch (err) {
            clearDeletedKeysMark(keysToMark);
            showToast(
                `Gagal menyinkronkan reset ujian ${studentName} ke server. Periksa koneksi lalu coba lagi.`,
                'error'
            );
        }
    }, [markKeysAsDeletedTemporarily, clearDeletedKeysMark, syncToFirebase, showToast]);

    // --- HANDLER BANK SOAL (GURU) ---
    const handleAddSoal = (newQuestion) => {
        const newSoal = {
            id: Date.now() + Math.floor(Math.random() * 10000),
            ...newQuestion,
            imageUrl: newQuestion.imageUrl || '',
            options: Array.isArray(newQuestion.options)
                ? newQuestion.options
                : ['A', 'B', 'C', 'D'].map(k => newQuestion.options?.[k] || ''),
            key: newQuestion.key.toUpperCase(),
        };
        const updatedBank = [...bankSoal, newSoal];
        setBankSoal(updatedBank);
        syncToFirebase('bankSoal', updatedBank);
        showToast(`Soal ${newQuestion.subject} berhasil ditambahkan!`, 'success');
    };

    const handleBulkAddSoal = (newQuestionsList) => {
        const normalized = normalizeBankSoal(newQuestionsList);
        const updatedBank = [...bankSoal, ...normalized];
        setBankSoal(updatedBank);
        syncToFirebase('bankSoal', updatedBank);
        showToast(`${normalized.length} soal berhasil ditambahkan ke Bank Soal!`, 'success');
    };

    const handleEditSoal = (updatedQuestion) => {
        const updatedBank = bankSoal.map(soal =>
            soal.id === updatedQuestion.id
                ? {
                      ...updatedQuestion,
                      imageUrl: updatedQuestion.imageUrl || '',
                      key: updatedQuestion.key.toUpperCase(),
                  }
                : soal
        );
        setBankSoal(updatedBank);
        syncToFirebase('bankSoal', updatedBank);
        showToast('Soal berhasil diperbarui!', 'success');
    };

    const handleDeleteSoal = (soalIdToDelete) => {
        const updatedBank = bankSoal.filter(soal => soal.id !== soalIdToDelete);
        setBankSoal(updatedBank);
        syncToFirebase('bankSoal', updatedBank);
        showToast('Soal berhasil dihapus!', 'error');
    };

    const handleDeleteAllSoalByFilter = (subject, grade) => {
        const updatedBank = bankSoal.filter(
            soal => !(soal.subject === subject && Number(soal.grade) === Number(grade))
        );
        setBankSoal(updatedBank);
        syncToFirebase('bankSoal', updatedBank);
        showToast(`Seluruh soal ${subject} Kelas ${grade} berhasil dihapus!`, 'error');
    };

    const handleViewExamDetail = (result) => {
        setSelectedExamResult(result);
    };

    const handleBackToResults = () => {
        setSelectedExamResult(null);
    };

    // --- HANDLER UJIAN SISWA ---
    const handleStartExam = (exam) => {
        const activeStudentName = String(currentUser?.name || '').trim().toLowerCase();
        const activeStudentUser = String(currentUser?.username || '').trim().toLowerCase();
        const currentList = completedExamsRef.current || completedExams;

        const hasCompleted = currentList.some(e => {
            if (String(e.examId) !== String(exam.id)) return false;
            if (e.studentUsername && activeStudentUser) {
                return String(e.studentUsername).trim().toLowerCase() === activeStudentUser;
            }
            return String(e.studentName || '').trim().toLowerCase() === activeStudentName;
        });

        if (hasCompleted) {
            showToast("Anda sudah menyelesaikan asesmen ini. Tidak dapat mengulang.", 'warning');
            return;
        }

        const relevantQuestions = bankSoal.filter(
            soal => soal.subject === exam.subject && Number(soal.grade) === Number(exam.grade)
        );

        if (relevantQuestions.length < exam.totalQuestions) {
            showToast(
                `Gagal memulai: Hanya tersedia ${relevantQuestions.length} soal, tetapi asesmen membutuhkan ${exam.totalQuestions} soal.`,
                'error'
            );
            return;
        }

        clearExamSessionStorageByExamId(exam.id);
        setActiveExam(exam);
    };

    const handleFinishExam = useCallback(async (score, answers, violationCount = 0) => {
        const userObj = currentUserRef.current || currentUser;
        const examObj = activeExamRef.current || activeExam;
        if (!userObj || !examObj) return;

        const studentNameClean = String(userObj.name || '').trim();
        const studentUsernameClean = String(userObj.username || '').trim().toLowerCase();
        const resultKey = getStudentResultKey(examObj.id, studentNameClean, studentUsernameClean);
        const legacyKey = getStudentResultKey(examObj.id, studentNameClean);
        clearDeletedKeysMark([resultKey, legacyKey]);

        const existingList = completedExamsRef.current || [];
        const existingEntry = existingList.find(e => {
            if (String(e.examId) !== String(examObj.id)) return false;
            if (e.studentUsername && studentUsernameClean) {
                return String(e.studentUsername).trim().toLowerCase() === studentUsernameClean;
            }
            return String(e.studentName || '').trim().toLowerCase() === studentNameClean.toLowerCase();
        });

        let result;

        const safeAnswers = {};
        if (answers && typeof answers === 'object') {
            Object.entries(answers).forEach(([qId, val]) => {
                const cleanKey = String(Math.floor(Number(qId)) || qId).replace(/[.#$/[\]]/g, '_');
                safeAnswers[cleanKey] = val;
            });
        }

        const safeScore = Number.isFinite(Number(score)) ? Number(score) : 0;
        const safeViolations = Number.isFinite(Number(violationCount)) ? Number(violationCount) : 0;

        if (!existingEntry) {
            result = normalizeCompletedItem({
                examId: examObj.id,
                name: examObj.name,
                studentId: userObj.id ?? null,
                studentUsername: studentUsernameClean || null,
                studentName: studentNameClean,
                subject: migrateSubjectName(examObj.subject),
                grade: Number(examObj.grade) || userObj.grade || 0,
                score: safeScore,
                answers: safeAnswers,
                violationCount: safeViolations,
                date: new Date().toLocaleString('id-ID'),
            });

            const updatedCompleted = mergeCompletedExams(existingList, [result]);
            completedExamsRef.current = updatedCompleted;
            setCompletedExams(updatedCompleted);

            try {
                await syncToFirebase('completedExams', updatedCompleted);
                showToast(
                    safeViolations >= 3
                        ? 'Asesmen dihentikan otomatis karena melebihi batas pindah tab!'
                        : 'Jawaban berhasil dikirim! Anda telah menyelesaikan asesmen.',
                    safeViolations >= 3 ? 'warning' : 'success'
                );
            } catch (err) {
                // Simpan ke localStorage agar otomatis dikirim ulang saat koneksi pulih
                try {
                    const prevPending = loadLocalSession(LOCAL_STORAGE_KEY_PENDING_RESULTS, []);
                    localStorage.setItem(
                        LOCAL_STORAGE_KEY_PENDING_RESULTS,
                        JSON.stringify(mergeCompletedExams(prevPending, [result]))
                    );
                } catch (_) {}

                showToast(
                    'Hasil tersimpan lokal di perangkat. Sinkronisasi ke server akan dilanjutkan otomatis saat koneksi pulih.',
                    'warning'
                );
            }
        } else {
            result = existingEntry;
        }

        clearExamSessionStorageByExamId(examObj.id);
        setExamResults(result);
        setActiveExam(null);
    }, [currentUser, activeExam, clearDeletedKeysMark, syncToFirebase, showToast]);

    const handleBackToDashboard = () => {
        setExamResults(null);
    };

    if (isDbLoading) {
        return (
            <div className="App" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
                <div style={{ textAlign: 'center', padding: '30px' }}>
                    <i className="fas fa-spinner fa-spin" style={{ fontSize: '2.4rem', color: '#2563eb', marginBottom: '12px' }}></i>
                    <h3>Menghubungkan ke Server Ujian...</h3>
                </div>
            </div>
        );
    }

    let content;

    if (activeExam) {
        content = <Ujian exam={activeExam} onFinish={handleFinishExam} bankSoal={bankSoal} />;
    } else if (examResults) {
        content = (
            <div className="exam-result-container">
                <h1>Asesmen Selesai!</h1>
                <div className="score-box">
                    <div style={{ fontSize: '2.6rem', color: '#16a34a', marginBottom: '10px' }}>
                        <i className="fas fa-check-circle"></i>
                    </div>
                    <h2 style={{ color: '#16a34a', marginBottom: '8px' }}>
                        Selamat, Anda Telah Berhasil Menyelesaikan Asesmen!
                    </h2>
                    <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                        Jawaban Anda untuk <strong>{examResults.name}</strong> ({examResults.subject}) telah berhasil dikirim dan tersimpan pada {examResults.date}.
                    </p>
                </div>
                <button onClick={handleBackToDashboard} className="back-button" style={{ marginTop: '20px' }}>
                    Kembali ke Dashboard
                </button>
            </div>
        );
    } else if (currentUser) {
        if (selectedExamResult && (currentUser.role === 'admin' || currentUser.role === 'guru')) {
            content = (
                <ExamDetail
                    result={selectedExamResult}
                    onBack={handleBackToResults}
                    bankSoal={bankSoal}
                    examsList={examsList}
                />
            );
        } else if (currentUser.role === 'admin') {
            content = (
                <AdminDashboard
                    user={currentUser}
                    onLogout={handleLogout}
                    allUsers={allUsers}
                    onUpdateUsers={handleUpdateUsers}
                    showToast={showToast}
                    bankSoal={bankSoal}
                    onUpdateQuestions={handleUpdateQuestions}
                    onAddSoal={handleAddSoal}
                    onBulkAddSoal={handleBulkAddSoal}
                    onEditSoal={handleEditSoal}
                    onDeleteSoal={handleDeleteSoal}
                    onDeleteAllSoal={handleDeleteAllSoalByFilter}
                    subjectAssignments={subjectAssignments}
                    onUpdateAssignments={handleUpdateAssignments}
                    examsList={examsList}
                    onUpdateExams={handleUpdateExamsList}
                    onAddExam={handleAddExam}
                    onToggleExamStatus={handleToggleExamStatus}
                    onDeleteExam={handleDeleteExam}
                    onResetExamToken={handleResetExamToken}
                    completedExams={completedExams}
                    onViewDetail={handleViewExamDetail}
                    onResetStudentExam={handleResetStudentExam}
                    onRestoreBackup={handleRestoreBackup}
                />
            );
        } else if (currentUser.role === 'guru') {
            content = (
                <GuruDashboard
                    user={currentUser}
                    onLogout={handleLogout}
                    examsList={examsList}
                    onAddExam={handleAddExam}
                    onToggleExamStatus={handleToggleExamStatus}
                    onDeleteExam={handleDeleteExam}
                    onResetExamToken={handleResetExamToken}
                    allCompletedExams={completedExams}
                    showToast={showToast}
                    onViewDetail={handleViewExamDetail}
                    bankSoal={bankSoal}
                    onAddSoal={handleAddSoal}
                    onBulkAddSoal={handleBulkAddSoal}
                    onEditSoal={handleEditSoal}
                    onDeleteSoal={handleDeleteSoal}
                    onDeleteAllSoal={handleDeleteAllSoalByFilter}
                    onResetStudentExam={handleResetStudentExam}
                    subjectAssignments={subjectAssignments}
                />
            );
        } else {
            const activeStudentName = String(currentUser.name || '').trim().toLowerCase();
            const activeStudentUser = String(currentUser.username || '').trim().toLowerCase();
            const studentCompletedExams = completedExams.filter(e => {
                if (e.studentUsername && activeStudentUser) {
                    return String(e.studentUsername).trim().toLowerCase() === activeStudentUser;
                }
                return String(e.studentName || '').trim().toLowerCase() === activeStudentName;
            });

            content = (
                <SiswaDashboard
                    user={currentUser}
                    onLogout={handleLogout}
                    onStartExam={handleStartExam}
                    availableExams={examsList}
                    completedExams={studentCompletedExams}
                    showToast={showToast}
                />
            );
        }
    } else {
        content = <Login onLogin={handleLogin} />;
    }

    return (
        <div className="App">
            {content}
            <button
                type="button"
                className="theme-toggle-btn"
                onClick={toggleTheme}
                title="Ganti Tema Tampilan"
            >
                <i className={theme === 'light' ? 'fas fa-moon' : 'fas fa-sun'}></i>
                <span>{theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}</span>
            </button>
            <Toast
                message={toastState.message}
                type={toastState.type}
                isVisible={toastState.isVisible}
                onClose={hideToast}
            />
        </div>
    );
}

export default App;
