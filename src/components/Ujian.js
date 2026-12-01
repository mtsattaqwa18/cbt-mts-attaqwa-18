import React, { useState, useEffect, useCallback, useRef } from 'react';
import './Ujian.css';

const LABELS = ['A', 'B', 'C', 'D'];
const MAX_WARNINGS = 3; // Maksimal 3x peringatan; pelanggaran ke-4 otomatis selesai
const FORCE_SUBMIT_VIOLATION_COUNT = MAX_WARNINGS + 1;
const VIOLATION_DEBOUNCE_MS = 1200;

const normalizeOptions = (options) => {
    if (Array.isArray(options)) return options;
    if (options && typeof options === 'object') {
        return LABELS.map(k => options[k] || '');
    }
    return ['', '', '', ''];
};

const shuffleArray = (arr) => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
};

const isArabicText = (text) => /[\u0600-\u06FF]/.test(String(text || ''));

const buildSessionQuestions = (exam, bankSoal) => {
    const filtered = (Array.isArray(bankSoal) ? bankSoal : []).filter(
        q => q && q.subject === exam.subject && Number(q.grade) === Number(exam.grade)
    );

    const orderedQuestions = exam.shuffleQuestions ? shuffleArray(filtered) : filtered;
    const selectedQuestions = orderedQuestions.slice(0, Number(exam.totalQuestions));

    return selectedQuestions.map(q => {
        const rawOpts = normalizeOptions(q.options);
        const mappedOptions = rawOpts.map((text, idx) => ({
            text,
            originalKey: LABELS[idx],
        }));

        return {
            ...q,
            displayOptions: exam.shuffleOptions ? shuffleArray(mappedOptions) : mappedOptions,
        };
    });
};

const loadSavedSession = (sessionKey) => {
    try {
        const raw = localStorage.getItem(sessionKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (err) {
        return null;
    }
};

function Ujian({ exam, onFinish, bankSoal = [] }) {
    const sessionKey = `cbt_exam_session_${exam.id}_${exam.subject}_${exam.grade}`;
    const savedSessionRef = useRef(loadSavedSession(sessionKey));

    // Sembunyikan tombol mode terang/gelap yang berada di luar alur komponen Ujian saat ujian aktif
    useEffect(() => {
        const hiddenElements = [];
        const candidates = document.querySelectorAll('button, [role="button"], a, div');

        candidates.forEach((el) => {
            if (el.closest('.ujian-container')) return;
            const aria = (el.getAttribute('aria-label') || '').toLowerCase();
            const cls = (typeof el.className === 'string' ? el.className : '').toLowerCase();
            const txt = (el.textContent || '').trim().toLowerCase();
            const style = window.getComputedStyle(el);
            const isFloatingBottomLeft =
                (style.position === 'fixed' || style.position === 'absolute') &&
                parseFloat(style.bottom) >= 0 &&
                parseFloat(style.left) >= 0 &&
                el.offsetWidth > 0 &&
                el.offsetWidth <= 180 &&
                el.offsetHeight <= 80;

            const isThemeButton =
                aria.includes('theme') ||
                aria.includes('gelap') ||
                aria.includes('terang') ||
                aria.includes('dark') ||
                cls.includes('theme-toggle') ||
                cls.includes('dark-toggle') ||
                cls.includes('mode-toggle') ||
                (isFloatingBottomLeft && (txt.includes('gelap') || txt.includes('terang') || txt.includes('dark') || txt.includes('light')));

            if (isThemeButton) {
                hiddenElements.push({ el, prevDisplay: el.style.display });
                el.style.display = 'none';
            }
        });

        return () => {
            hiddenElements.forEach(({ el, prevDisplay }) => {
                el.style.display = prevDisplay;
            });
        };
    }, []);

    // Kunci daftar soal sekali saja saat komponen dipasang agar update bankSoal dari Firebase tidak mengacak ulang
    const [questions] = useState(() => {
        const saved = savedSessionRef.current;
        if (saved && Array.isArray(saved.questions) && saved.questions.length >= Number(exam.totalQuestions)) {
            return saved.questions;
        }
        return buildSessionQuestions(exam, bankSoal);
    });

    const hasEnoughQuestions = questions.length >= Number(exam.totalQuestions);

    // Hitung sisa waktu berdasarkan endTime tersimpan agar reload di HP tidak menambah/mereset waktu ujian
    const endTimeRef = useRef(
        (() => {
            const saved = savedSessionRef.current;
            if (saved && typeof saved.endTime === 'number' && saved.endTime > Date.now()) {
                return saved.endTime;
            }
            return Date.now() + Number(exam.timeLimit) * 1000;
        })()
    );

    const [prepCountdown, setPrepCountdown] = useState(() => {
        const saved = savedSessionRef.current;
        if (saved && saved.prepDone) return 0;
        return 5;
    });
    const isExamStarted = prepCountdown === 0;

    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(() => {
        const saved = savedSessionRef.current;
        if (saved && typeof saved.currentQuestionIndex === 'number') {
            return Math.min(Math.max(0, saved.currentQuestionIndex), Math.max(0, questions.length - 1));
        }
        return 0;
    });

    const [answers, setAnswers] = useState(() => {
        const saved = savedSessionRef.current;
        return saved && saved.answers && typeof saved.answers === 'object' ? saved.answers : {};
    });

    const [timeLeft, setTimeLeft] = useState(() => {
        const remainingSeconds = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
        return remainingSeconds;
    });

    // State pelacakan pindah tab / keluar halaman (1x-3x peringatan, ke-4 otomatis selesai)
    const [violationCount, setViolationCount] = useState(() => {
        const saved = savedSessionRef.current;
        return saved && typeof saved.violationCount === 'number' ? saved.violationCount : 0;
    });
    const [showViolationModal, setShowViolationModal] = useState(false);

    const isSubmittedRef = useRef(false);
    const lastViolationTimeRef = useRef(0);
    const latestStateRef = useRef({
        questions,
        answers,
        violationCount,
        onFinish,
    });

    useEffect(() => {
        latestStateRef.current = {
            questions,
            answers,
            violationCount,
            onFinish,
        };
    }, [questions, answers, violationCount, onFinish]);

    const clearSavedSession = useCallback(() => {
        try {
            localStorage.removeItem(sessionKey);
        } catch (err) {
            // Abaikan error penyimpanan lokal
        }
    }, [sessionKey]);

    // Simpan progres ke localStorage agar jika HP reload/keluar sementara, urutan soal, nomor, & jawaban tetap aman
    useEffect(() => {
        if (!hasEnoughQuestions || isSubmittedRef.current) return;
        try {
            const payload = {
                questions,
                answers,
                currentQuestionIndex,
                violationCount,
                prepDone: isExamStarted,
                endTime: endTimeRef.current,
            };
            localStorage.setItem(sessionKey, JSON.stringify(payload));
        } catch (err) {
            // Abaikan jika storage penuh
        }
    }, [
        sessionKey,
        hasEnoughQuestions,
        questions,
        answers,
        currentQuestionIndex,
        violationCount,
        isExamStarted,
    ]);

    const calculateScoreFromData = useCallback((questionList, answerMap) => {
        let totalScore = 0;
        let maxScore = 0;

        (Array.isArray(questionList) ? questionList : []).forEach(q => {
            const qWeight = Number(q.weight);
            const normalizedWeight = Number.isFinite(qWeight) && qWeight > 0 ? qWeight : 1;
            maxScore += normalizedWeight;

            const studentAnswer = answerMap ? answerMap[q.id] : undefined;
            if (studentAnswer && String(studentAnswer).trim().toUpperCase() === String(q.key || '').trim().toUpperCase()) {
                totalScore += normalizedWeight;
            }
        });

        if (maxScore <= 0) return 0;
        const calculated = Math.round((totalScore / maxScore) * 100);
        return Number.isFinite(calculated) ? calculated : 0;
    }, []);

    const dispatchFinishResult = useCallback(
        (scoreValue, answersSnapshot, violationsSnapshot) => {
            const safeScore = Number.isFinite(Number(scoreValue)) ? Number(scoreValue) : 0;
            const safeAnswers = answersSnapshot && typeof answersSnapshot === 'object' ? answersSnapshot : {};
            const safeViolations = Number.isFinite(Number(violationsSnapshot)) ? Number(violationsSnapshot) : 0;
            const finishFn = latestStateRef.current.onFinish || onFinish;

            if (typeof finishFn !== 'function') return;

            try {
                const maybePromise = finishFn(safeScore, safeAnswers, safeViolations);
                if (maybePromise && typeof maybePromise.catch === 'function') {
                    maybePromise.catch(() => {
                        isSubmittedRef.current = false;
                    });
                }
            } catch (err) {
                isSubmittedRef.current = false;
            }
        },
        [onFinish]
    );

    const handleSubmit = useCallback(
        (isForced = false, finalViolationCount = violationCount) => {
            if (isSubmittedRef.current) return;

            const currentQuestions = latestStateRef.current.questions;
            const currentAnswers = latestStateRef.current.answers;
            const totalAnswered = Object.keys(currentAnswers || {}).length;

            if (!isForced && totalAnswered < currentQuestions.length) {
                const remaining = currentQuestions.length - totalAnswered;
                const confirmed = window.confirm(
                    `Anda baru menjawab ${totalAnswered} dari ${currentQuestions.length} soal. ${remaining} soal belum terjawab. Yakin ingin mengakhiri asesmen?`
                );
                if (!confirmed) {
                    return;
                }
            }

            isSubmittedRef.current = true;
            clearSavedSession();
            const score = calculateScoreFromData(currentQuestions, currentAnswers);
            const finalViolations =
                typeof finalViolationCount === 'number'
                    ? finalViolationCount
                    : latestStateRef.current.violationCount;

            dispatchFinishResult(score, currentAnswers, finalViolations);
        },
        [violationCount, clearSavedSession, calculateScoreFromData, dispatchFinishResult]
    );

    // --- COUNTDOWN PERSIAPAN 5 DETIK ---
    useEffect(() => {
        if (!hasEnoughQuestions) return;
        if (prepCountdown <= 0) return;

        const prepTimer = setInterval(() => {
            setPrepCountdown(prev => (prev <= 1 ? 0 : prev - 1));
        }, 1000);

        return () => clearInterval(prepTimer);
    }, [prepCountdown, hasEnoughQuestions]);

    // --- COUNTDOWN TIMER UJIAN BERBASIS END-TIME ---
    useEffect(() => {
        if (!isExamStarted || !hasEnoughQuestions) return;

        const updateTimer = () => {
            const remaining = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
            setTimeLeft(remaining);
        };

        updateTimer();
        const timer = setInterval(updateTimer, 1000);

        return () => clearInterval(timer);
    }, [isExamStarted, hasEnoughQuestions]);

    // Auto-submit saat waktu habis
    useEffect(() => {
        if (isExamStarted && timeLeft === 0 && !isSubmittedRef.current) {
            handleSubmit(true, violationCount);
        }
    }, [isExamStarted, timeLeft, handleSubmit, violationCount]);

    // --- DETEKSI PINDAH TAB / KELUAR HALAMAN BROWSER ---
    useEffect(() => {
        if (!isExamStarted || !hasEnoughQuestions) return;

        const recordViolation = () => {
            if (isSubmittedRef.current) return;

            const now = Date.now();
            if (now - lastViolationTimeRef.current < VIOLATION_DEBOUNCE_MS) return;
            lastViolationTimeRef.current = now;

            setViolationCount(prev => {
                const nextCount = prev + 1;
                if (nextCount >= FORCE_SUBMIT_VIOLATION_COUNT) {
                    handleSubmit(true, nextCount);
                } else {
                    setShowViolationModal(true);
                }
                return nextCount;
            });
        };

        const handleVisibilityChange = () => {
            if (document.hidden || document.visibilityState === 'hidden') {
                recordViolation();
            }
        };

        const handleBeforeUnload = (event) => {
            if (!isSubmittedRef.current) {
                event.preventDefault();
                event.returnValue = '';
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        window.addEventListener('beforeunload', handleBeforeUnload);

        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            window.removeEventListener('beforeunload', handleBeforeUnload);
        };
    }, [isExamStarted, hasEnoughQuestions, handleSubmit]);

    if (!hasEnoughQuestions) {
        return (
            <div className="ujian-container">
                <div className="no-questions-error">
                    <h2>Maaf, Soal Kurang!</h2>
                    <p>
                        Bank Soal {exam.subject} Kelas {exam.grade} hanya memiliki{' '}
                        <strong>{questions.length}</strong> soal, sedangkan ujian ini membutuhkan{' '}
                        <strong>{exam.totalQuestions}</strong> soal.
                    </p>
                    <p>Silakan kontak Guru untuk menambah soal.</p>
                    <button
                        type="button"
                        onClick={() => {
                            clearSavedSession();
                            dispatchFinishResult(0, {}, 0);
                        }}
                    >
                        Kembali ke Dashboard
                    </button>
                </div>
            </div>
        );
    }

    // --- TAMPILAN COUNTDOWN PERSIAPAN ---
    if (!isExamStarted) {
        return (
            <div
                className="ujian-container"
                style={{
                    textAlign: 'center',
                    padding: '50px 24px',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                }}
            >
                <h2 style={{ color: '#0f172a' }}>{exam.name}</h2>
                <p style={{ color: '#475569', marginBottom: '24px' }}>
                    {exam.subject} &bull; Kelas {exam.grade} &bull; {exam.totalQuestions} Soal ({exam.timeLimit / 60} Menit)
                </p>

                <div className="prep-countdown-circle">
                    <span>{prepCountdown}</span>
                </div>

                <p style={{ fontWeight: 600, fontSize: '1.05rem', marginTop: '20px', color: '#0f172a' }}>
                    Asesmen akan dimulai dalam {prepCountdown} detik...
                </p>
                <p style={{ color: '#dc2626', fontSize: '0.9rem', maxWidth: '480px', margin: '8px auto 0' }}>
                    <i className="fas fa-exclamation-triangle" style={{ marginRight: '6px' }}></i>
                    Perhatian: Dilarang berpindah tab atau keluar dari halaman browser selama asesmen berlangsung (Maksimal {MAX_WARNINGS}x peringatan; pelanggaran ke-{FORCE_SUBMIT_VIOLATION_COUNT} otomatis selesai).
                </p>
            </div>
        );
    }

    const handleAnswer = (questionId, originalOptionKey) => {
        setAnswers(prev => ({
            ...prev,
            [questionId]: originalOptionKey,
        }));
    };

    const formatTime = (seconds) => {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const remainingSeconds = seconds % 60;
        const isCritical = seconds <= 60;

        const formatted =
            hours > 0
                ? `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${remainingSeconds
                      .toString()
                      .padStart(2, '0')}`
                : `${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;

        return (
            <span className={`countdown-badge ${isCritical ? 'critical' : ''}`}>
                <i className="fas fa-clock" style={{ marginRight: '6px' }}></i>
                {formatted}
            </span>
        );
    };

    const currentQuestion = questions[currentQuestionIndex];

    return (
        <div
            className="ujian-container"
            style={{
                backgroundColor: '#ffffff',
                color: '#0f172a',
            }}
        >
            {/* MODAL PERINGATAN PINDAH TAB / KELUAR HALAMAN */}
            {showViolationModal && (
                <div className="violation-overlay">
                    <div className="violation-modal">
                        <div className="violation-icon">
                            <i className="fas fa-exclamation-triangle"></i>
                        </div>
                        <h3>Peringatan Pelanggaran Layar!</h3>
                        <p>
                            Sistem mendeteksi Anda berpindah tab atau keluar dari halaman asesmen.
                        </p>
                        <div className="violation-counter-box">
                            Peringatan ke-<strong>{violationCount}</strong> dari <strong>{MAX_WARNINGS}</strong>
                        </div>
                        <p style={{ fontSize: '0.88rem', color: '#475569' }}>
                            Jika terjadi pelanggaran ke-{FORCE_SUBMIT_VIOLATION_COUNT} (setelah {MAX_WARNINGS}x peringatan), asesmen akan otomatis dikumpulkan.
                        </p>
                        <button
                            type="button"
                            className="start-button"
                            onClick={() => setShowViolationModal(false)}
                            style={{ marginTop: '12px', width: '100%' }}
                        >
                            Saya Mengerti &amp; Lanjutkan Asesmen
                        </button>
                    </div>
                </div>
            )}

            <header className="ujian-header">
                <div>
                    <h2 style={{ margin: 0, color: '#ffffff' }}>
                        {exam.name} - Kelas {exam.grade}
                    </h2>
                    {violationCount > 0 && (
                        <small style={{ color: '#fecaca', fontWeight: 700 }}>
                            Peringatan Keluar Layar: {violationCount}/{MAX_WARNINGS}
                        </small>
                    )}
                </div>
                <div className="timer">Sisa Waktu: {formatTime(timeLeft)}</div>
            </header>

            <main className="ujian-main" style={{ backgroundColor: '#ffffff', color: '#0f172a' }}>
                <div className="question-navigation">
                    {questions.map((q, index) => {
                        const isCurrent = currentQuestionIndex === index;
                        const isAnswered = Boolean(answers[q.id]);
                        return (
                            <button
                                key={q.id}
                                type="button"
                                className={`nav-button ${isCurrent ? 'active' : ''} ${
                                    isAnswered ? 'answered' : ''
                                }`}
                                style={{
                                    backgroundColor: isAnswered ? '#0f766e' : '#f1f5f9',
                                    color: isAnswered ? '#ffffff' : '#0f172a',
                                    WebkitTextFillColor: isAnswered ? '#ffffff' : '#0f172a',
                                    borderColor: isAnswered ? '#0f766e' : '#94a3b8',
                                    opacity: 1,
                                }}
                                onClick={() => setCurrentQuestionIndex(index)}
                                title={isAnswered ? 'Sudah Dijawab' : 'Belum Dijawab'}
                            >
                                {index + 1}
                            </button>
                        );
                    })}
                </div>

                {currentQuestion && (
                    <div
                        className="question-card"
                        style={{
                            backgroundColor: '#f8fafc',
                            color: '#0f172a',
                            borderColor: '#cbd5e1',
                            opacity: 1,
                        }}
                    >
                        <div
                            className="question-text"
                            dir={isArabicText(currentQuestion.text) ? 'rtl' : 'ltr'}
                            style={{
                                color: '#0f172a',
                                WebkitTextFillColor: '#0f172a',
                                opacity: 1,
                                fontSize: isArabicText(currentQuestion.text) ? '1.35rem' : '1.05rem',
                                lineHeight: isArabicText(currentQuestion.text) ? '1.9' : '1.55',
                            }}
                        >
                            <strong style={{ color: '#0f172a', WebkitTextFillColor: '#0f172a' }}>
                                Soal {currentQuestionIndex + 1} / {questions.length}
                            </strong>{' '}
                            ({currentQuestion.weight} Poin):{' '}
                            <span style={{ color: '#0f172a', WebkitTextFillColor: '#0f172a' }}>
                                {currentQuestion.text}
                            </span>

                            {currentQuestion.imageUrl && (
                                <div style={{ marginTop: '12px', textAlign: 'center' }}>
                                    <img
                                        src={currentQuestion.imageUrl}
                                        alt="Gambar Soal"
                                        style={{
                                            maxWidth: '100%',
                                            maxHeight: '280px',
                                            borderRadius: '10px',
                                            border: '1px solid #cbd5e1',
                                        }}
                                    />
                                </div>
                            )}
                        </div>
                        <div className="options">
                            {currentQuestion.displayOptions.map((optObj, index) => {
                                const displayLabel = LABELS[index];
                                const arabicOpt = isArabicText(optObj.text);
                                return (
                                    <label
                                        key={optObj.originalKey}
                                        className="option-label"
                                        dir={arabicOpt ? 'rtl' : 'ltr'}
                                        style={{
                                            backgroundColor: '#ffffff',
                                            color: '#0f172a',
                                            WebkitTextFillColor: '#0f172a',
                                            borderColor: '#cbd5e1',
                                            opacity: 1,
                                            fontSize: arabicOpt ? '1.2rem' : '0.98rem',
                                        }}
                                    >
                                        <input
                                            type="radio"
                                            name={`q-${currentQuestion.id}`}
                                            value={optObj.originalKey}
                                            checked={answers[currentQuestion.id] === optObj.originalKey}
                                            onChange={() => handleAnswer(currentQuestion.id, optObj.originalKey)}
                                        />
                                        <span style={{ color: '#0f172a', WebkitTextFillColor: '#0f172a' }}>
                                            {displayLabel}. {optObj.text}
                                        </span>
                                    </label>
                                );
                            })}
                        </div>
                    </div>
                )}

            </main>

            <footer
                className="ujian-footer"
                style={{
                    backgroundColor: '#f8fafc',
                    color: '#0f172a',
                }}
            >
                <button
                    type="button"
                    onClick={() => setCurrentQuestionIndex(prev => Math.max(0, prev - 1))}
                    disabled={currentQuestionIndex === 0}
                >
                    &lt; Sebelumnya
                </button>

                {currentQuestionIndex < questions.length - 1 ? (
                    <button
                        type="button"
                        onClick={() => setCurrentQuestionIndex(prev => prev + 1)}
                    >
                        Selanjutnya &gt;
                    </button>
                ) : (
                    <button
                        type="button"
                        onClick={() => handleSubmit(false)}
                        className="submit-button"
                    >
                        Selesai Asesmen
                    </button>
                )}
            </footer>
        </div>
    );
}

export default Ujian;
