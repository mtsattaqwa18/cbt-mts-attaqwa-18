// src/components/AdminDashboard.js
import React, { useState, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { SUBJECT_GROUPS, ALL_SUBJECTS, GRADES } from '../constants/subjects';
import { generateExamToken, normalizeToken } from '../utils/tokenUtils';
import './AdminDashboard.css';

const LABELS = ['A', 'B', 'C', 'D'];

// Generator ID Integer Unik (aman dari tabrakan saat loop import cepat)
let uidCounter = 0;
const generateUniqueId = () => {
    uidCounter = (uidCounter + 1) % 1000;
    return Date.now() * 1000 + uidCounter;
};

// Generator Username Unik Siswa (Contoh: della.7482)
const generateUniqueUsername = (fullName, grade, existingUsernames = new Set()) => {
    const cleanFirstName =
        (fullName || 'siswa')
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, '')
            .trim()
            .split(/\s+/)[0] || 'siswa';

    let candidate = '';
    let attempts = 0;

    do {
        const randomDigits = Math.floor(100 + Math.random() * 900); // 100 - 999
        candidate = `${cleanFirstName}.${grade || 7}${randomDigits}`;
        attempts += 1;
    } while (existingUsernames.has(candidate) && attempts < 100);

    existingUsernames.add(candidate);
    return candidate;
};

// Generator Username Unik Guru (Contoh: guru.ridhan482)
const generateUniqueTeacherUsername = (fullName, existingUsernames = new Set()) => {
    const cleanFirstName =
        (fullName || 'guru')
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, '')
            .trim()
            .split(/\s+/)[0] || 'guru';

    let candidate = '';
    let attempts = 0;

    do {
        const randomDigits = Math.floor(100 + Math.random() * 900); // 100 - 999
        candidate = `guru.${cleanFirstName}${randomDigits}`;
        attempts += 1;
    } while (existingUsernames.has(candidate) && attempts < 100);

    existingUsernames.add(candidate);
    return candidate;
};

// Generator Password Acak 6 Karakter (tanpa karakter membingungkan seperti O/0, I/1/l)
const generateUniquePassword = (length = 6) => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let result = '';
    for (let i = 0; i < length; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
};

const getEffectiveExamToken = (exam) =>
    normalizeToken(exam?.examToken || exam?.token || '');

const normalizeOptions = (options) => {
    if (Array.isArray(options)) return options;
    if (options && typeof options === 'object') {
        return LABELS.map(k => options[k] || '');
    }
    return ['', '', '', ''];
};

const isArabicText = (text) => /[\u0600-\u06FF]/.test(String(text || ''));

const escapeHtml = (value) =>
    String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

function AdminDashboard({
    user,
    onLogout,
    allUsers = [],
    onUpdateUsers,
    showToast,
    bankSoal = [],
    onUpdateQuestions,
    onAddSoal,
    onBulkAddSoal,
    onEditSoal,
    onDeleteSoal,
    onDeleteAllSoal,
    subjectAssignments = [],
    onUpdateAssignments,
    examsList = [],
    onUpdateExams,
    onAddExam,
    onToggleExamStatus,
    onDeleteExam,
    onResetExamToken,
    completedExams = [],
    allCompletedExams = null,
    onViewDetail,
    onResetStudentExam,
    onRestoreBackup,
}) {
    const [activeTab, setActiveTab] = useState('students');
    const [gradeFilter, setGradeFilter] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [teacherSearchQuery, setTeacherSearchQuery] = useState('');

    // State draft lokal untuk input token manual agar tidak bentrok dengan real-time sync saat mengetik
    const [tokenDrafts, setTokenDrafts] = useState({});

    useEffect(() => {
        setTokenDrafts(prev => {
            const next = {};
            examsList.forEach(ex => {
                next[ex.id] = prev[ex.id] !== undefined ? prev[ex.id] : getEffectiveExamToken(ex);
            });
            return next;
        });
    }, [examsList]);

    // State Tab Bank Soal & Import Soal
    const [selectedSubject, setSelectedSubject] = useState(ALL_SUBJECTS[0]);
    const [selectedGrade, setSelectedGrade] = useState(GRADES[0] || 7);
    const [editingQuestion, setEditingQuestion] = useState(null);
    const [newQuestion, setNewQuestion] = useState({
        text: '',
        imageUrl: '',
        options: ['', '', '', ''],
        key: 'A',
        weight: 10,
    });

    // State filter Riwayat Nilai per Mata Pelajaran, per Kelas & Pencarian
    const [resultFilterSubject, setResultFilterSubject] = useState('all');
    const [resultFilterGrade, setResultFilterGrade] = useState('all');
    const [resultSearchQuery, setResultSearchQuery] = useState('');
    const [resettingRowKey, setResettingRowKey] = useState(null);

    // Form buat jadwal asesmen baru di Dashboard Admin
    const [examForm, setExamForm] = useState({
        name: '',
        subject: ALL_SUBJECTS[0],
        grade: 7,
        totalQuestions: 10,
        timeLimitMinutes: 30,
        kkm: 75,
        shuffleQuestions: true,
        shuffleOptions: true,
        requireToken: false,
        examToken: '',
    });
    const [examFilterGrade, setExamFilterGrade] = useState('all');
    const [examSearchQuery, setExamSearchQuery] = useState('');

    // Form tambah siswa baru
    const [newStudentForm, setNewStudentForm] = useState({
        name: '',
        username: '',
        password: '',
        grade: 7,
    });

    // Form tambah guru baru
    const [newTeacherForm, setNewTeacherForm] = useState({
        name: '',
        username: '',
        password: '',
    });

    // Form penugasan guru & mapel
    const [assignmentForm, setAssignmentForm] = useState({
        teacherId: '',
        subject: ALL_SUBJECTS[0],
        grade: 7,
    });

    const effectiveCompletedExams = useMemo(() => {
        if (Array.isArray(allCompletedExams) && allCompletedExams.length > 0) {
            return allCompletedExams;
        }
        return Array.isArray(completedExams) ? completedExams : [];
    }, [allCompletedExams, completedExams]);

    const studentsList = allUsers.filter(u => u.role === 'siswa');
    const teachersList = allUsers.filter(u => u.role === 'guru');

    const filteredStudents = studentsList.filter(s => {
        const matchesGrade = gradeFilter === 'all' || Number(s.grade) === Number(gradeFilter);
        const matchesSearch =
            s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            s.username.toLowerCase().includes(searchQuery.toLowerCase());
        return matchesGrade && matchesSearch;
    });

    const filteredTeachers = teachersList.filter(t =>
        t.name.toLowerCase().includes(teacherSearchQuery.toLowerCase()) ||
        t.username.toLowerCase().includes(teacherSearchQuery.toLowerCase())
    );

    const filteredExams = examsList.filter(ex => {
        const matchesGrade = examFilterGrade === 'all' || Number(ex.grade) === Number(examFilterGrade);
        const tokenText = getEffectiveExamToken(ex).toLowerCase();
        const q = examSearchQuery.trim().toLowerCase();
        const matchesSearch =
            !q ||
            String(ex.name || '').toLowerCase().includes(q) ||
            String(ex.subject || '').toLowerCase().includes(q) ||
            tokenText.includes(q);
        return matchesGrade && matchesSearch;
    });

    // Soal sesuai filter mata pelajaran & kelas yang dipilih
    const filteredQuestions = useMemo(() => {
        return bankSoal.filter(
            q => q.subject === selectedSubject && Number(q.grade) === Number(selectedGrade)
        );
    }, [bankSoal, selectedSubject, selectedGrade]);

    // Riwayat nilai siswa terfilter per mata pelajaran, per kelas, dan pencarian
    const filteredResults = useMemo(() => {
        const q = resultSearchQuery.trim().toLowerCase();
        return effectiveCompletedExams.filter(res => {
            const matchesSub = resultFilterSubject === 'all' || res.subject === resultFilterSubject;
            const matchesGrade =
                resultFilterGrade === 'all' || Number(res.grade) === Number(resultFilterGrade);
            const matchesQuery =
                !q ||
                String(res.studentName || '').toLowerCase().includes(q) ||
                String(res.name || '').toLowerCase().includes(q) ||
                String(res.subject || '').toLowerCase().includes(q);
            return matchesSub && matchesGrade && matchesQuery;
        });
    }, [effectiveCompletedExams, resultFilterSubject, resultFilterGrade, resultSearchQuery]);

    const renderSubjectOptions = () =>
        SUBJECT_GROUPS.map(grp => (
            <optgroup key={grp.group} label={grp.group}>
                {grp.subjects.map(sub => (
                    <option key={sub} value={sub}>
                        {sub}
                    </option>
                ))}
            </optgroup>
        ));

    // --- HELPER BANK SOAL & IMPORT SOAL ---
    const commitBankSoalUpdate = (nextBankSoal, toastMsg, toastType = 'success') => {
        if (typeof onUpdateQuestions === 'function') {
            onUpdateQuestions(nextBankSoal);
            if (toastMsg && typeof showToast === 'function') {
                showToast(toastMsg, toastType);
            }
        } else if (typeof showToast === 'function') {
            showToast('Hubungkan prop onUpdateQuestions atau handler bank soal di App.js.', 'warning');
        }
    };

    const handleAddQuestionSubmit = (e) => {
        e.preventDefault();
        if (!newQuestion.text.trim()) {
            showToast('Teks pertanyaan wajib diisi.', 'warning');
            return;
        }
        if (newQuestion.options.some(opt => !opt.trim())) {
            showToast('Keempat pilihan jawaban (A, B, C, D) wajib diisi.', 'warning');
            return;
        }

        const payload = {
            text: newQuestion.text.trim(),
            imageUrl: (newQuestion.imageUrl || '').trim(),
            options: newQuestion.options.map(opt => opt.trim()),
            key: newQuestion.key,
            weight: Number(newQuestion.weight) || 10,
            subject: selectedSubject,
            grade: Number(selectedGrade),
        };

        if (typeof onAddSoal === 'function') {
            onAddSoal(payload);
        } else {
            const created = {
                ...payload,
                id: generateUniqueId(),
            };
            commitBankSoalUpdate([...bankSoal, created], 'Soal berhasil ditambahkan ke Bank Soal.');
        }

        setNewQuestion({
            text: '',
            imageUrl: '',
            options: ['', '', '', ''],
            key: 'A',
            weight: 10,
        });
    };

    const handleStartEdit = (soal) => {
        setEditingQuestion({
            ...soal,
            imageUrl: soal.imageUrl || '',
            options: normalizeOptions(soal.options),
        });
    };

    const handleSaveEdit = (e) => {
        e.preventDefault();
        if (!editingQuestion.text.trim() || editingQuestion.options.some(opt => !opt.trim())) {
            showToast('Pertanyaan dan semua opsi jawaban tidak boleh kosong.', 'warning');
            return;
        }

        const updatedSoal = {
            ...editingQuestion,
            text: editingQuestion.text.trim(),
            imageUrl: (editingQuestion.imageUrl || '').trim(),
            options: editingQuestion.options.map(opt => opt.trim()),
            weight: Number(editingQuestion.weight) || 10,
        };

        if (typeof onEditSoal === 'function') {
            onEditSoal(updatedSoal);
        } else {
            const nextList = bankSoal.map(item =>
                item.id === updatedSoal.id ? updatedSoal : item
            );
            commitBankSoalUpdate(nextList, 'Perubahan soal berhasil disimpan.');
        }

        setEditingQuestion(null);
    };

    const handleDeleteSingleQuestion = (soalId) => {
        if (!window.confirm('Yakin hapus soal ini?')) return;
        if (typeof onDeleteSoal === 'function') {
            onDeleteSoal(soalId);
        } else {
            const nextList = bankSoal.filter(item => item.id !== soalId);
            commitBankSoalUpdate(nextList, 'Soal berhasil dihapus.', 'info');
        }
    };

    const handleDeleteAllFilteredQuestions = () => {
        if (
            !window.confirm(
                `PERINGATAN! Hapus SEMUA (${filteredQuestions.length}) soal ${selectedSubject} Kelas ${selectedGrade}?`
            )
        ) {
            return;
        }
        if (typeof onDeleteAllSoal === 'function') {
            onDeleteAllSoal(selectedSubject, selectedGrade);
        } else {
            const nextList = bankSoal.filter(
                item => !(item.subject === selectedSubject && Number(item.grade) === Number(selectedGrade))
            );
            commitBankSoalUpdate(
                nextList,
                `Semua soal ${selectedSubject} Kelas ${selectedGrade} berhasil dihapus.`,
                'info'
            );
        }
    };

    const handleDownloadSoalTemplate = () => {
        const rows = [
            [
                'No',
                'Pertanyaan',
                'Opsi A',
                'Opsi B',
                'Opsi C',
                'Opsi D',
                'Kunci (A/B/C/D)',
                'Bobot Poin',
                'URL Gambar (Opsional)',
            ],
            [
                1,
                'Contoh: Rukun Islam yang kedua adalah...',
                'Syahadat',
                'Salat',
                'Zakat',
                'Puasa',
                'B',
                10,
                '',
            ],
        ];
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = [
            { wch: 5 },
            { wch: 45 },
            { wch: 20 },
            { wch: 20 },
            { wch: 20 },
            { wch: 20 },
            { wch: 15 },
            { wch: 12 },
            { wch: 30 },
        ];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Template Bank Soal');
        XLSX.writeFile(wb, `Template_Soal_${selectedSubject}_Kelas_${selectedGrade}.xlsx`);
        showToast('Template Excel Bank Soal berhasil diunduh!', 'info');
    };

    const handleUploadSoalExcel = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (evt) => {
            try {
                const data = new Uint8Array(evt.target.result);
                const wb = XLSX.read(data, { type: 'array' });
                const ws = wb.Sheets[wb.SheetNames[0]];
                const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });

                const importedQuestions = [];

                rows.slice(1).forEach((row) => {
                    if (!row || !row[1]) return;
                    const qText = String(row[1]).trim();
                    if (!qText || qText.toLowerCase().includes('pertanyaan')) return;

                    const opts = [
                        String(row[2] || '').trim(),
                        String(row[3] || '').trim(),
                        String(row[4] || '').trim(),
                        String(row[5] || '').trim(),
                    ];

                    if (opts.some(o => !o)) return;

                    const rawKey = String(row[6] || 'A').trim().toUpperCase();
                    const validKey = LABELS.includes(rawKey) ? rawKey : 'A';
                    const weightVal = parseInt(row[7], 10) || 10;
                    const imgUrl = String(row[8] || '').trim();

                    importedQuestions.push({
                        id: generateUniqueId(),
                        text: qText,
                        imageUrl: imgUrl,
                        options: opts,
                        key: validKey,
                        weight: weightVal,
                        subject: selectedSubject,
                        grade: Number(selectedGrade),
                    });
                });

                if (importedQuestions.length > 0) {
                    if (typeof onBulkAddSoal === 'function') {
                        onBulkAddSoal(importedQuestions);
                    } else {
                        commitBankSoalUpdate(
                            [...bankSoal, ...importedQuestions],
                            `${importedQuestions.length} soal berhasil diimpor ke ${selectedSubject} Kelas ${selectedGrade}!`
                        );
                    }
                } else {
                    showToast('Tidak ada baris soal valid ditemukan dalam file Excel.', 'warning');
                }
            } catch (err) {
                console.error(err);
                showToast('Gagal membaca file Excel soal.', 'error');
            }
        };
        reader.readAsArrayBuffer(file);
        e.target.value = null;
    };

    // --- KELOLA JADWAL ASESMEN & TOKEN ---
    const commitExamsUpdate = (updatedExams, message) => {
        if (typeof onUpdateExams === 'function') {
            onUpdateExams(updatedExams);
            if (message) showToast(message, 'success');
        } else {
            showToast('Hubungkan prop onUpdateExams di App.js agar perubahan jadwal & token tersimpan.', 'warning');
        }
    };

    const handleToggleFormRequireToken = (checked) => {
        setExamForm(prev => ({
            ...prev,
            requireToken: checked,
            examToken: checked ? (normalizeToken(prev.examToken) || generateExamToken(6)) : '',
        }));
    };

    const handleCreateExamFromAdmin = (e) => {
        e.preventDefault();
        if (!examForm.name.trim()) {
            showToast('Nama asesmen / jadwal ujian wajib diisi.', 'warning');
            return;
        }

        const availableCount = bankSoal.filter(
            q => q.subject === examForm.subject && Number(q.grade) === Number(examForm.grade)
        ).length;

        if (availableCount < Number(examForm.totalQuestions)) {
            showToast(
                `Bank Soal ${examForm.subject} Kelas ${examForm.grade} baru memiliki ${availableCount} soal (dibutuhkan ${examForm.totalQuestions} soal).`,
                'warning'
            );
        }

        const finalToken = examForm.requireToken
            ? (normalizeToken(examForm.examToken) || generateExamToken(6))
            : null;

        if (typeof onAddExam === 'function') {
            onAddExam({
                name: examForm.name.trim(),
                subject: examForm.subject,
                grade: Number(examForm.grade),
                totalQuestions: Number(examForm.totalQuestions),
                timeLimit: Number(examForm.timeLimitMinutes) * 60,
                kkm: Math.max(70, Number(examForm.kkm) || 75),
                shuffleQuestions: Boolean(examForm.shuffleQuestions),
                shuffleOptions: Boolean(examForm.shuffleOptions),
                requireToken: Boolean(examForm.requireToken),
                examToken: finalToken,
                token: finalToken,
            });
        } else if (typeof onUpdateExams === 'function') {
            const created = {
                id: generateUniqueId(),
                name: examForm.name.trim(),
                subject: examForm.subject,
                grade: Number(examForm.grade),
                totalQuestions: Number(examForm.totalQuestions),
                timeLimit: Number(examForm.timeLimitMinutes) * 60,
                kkm: Math.max(70, Number(examForm.kkm) || 75),
                shuffleQuestions: Boolean(examForm.shuffleQuestions),
                shuffleOptions: Boolean(examForm.shuffleOptions),
                requireToken: Boolean(examForm.requireToken),
                examToken: finalToken,
                token: finalToken,
                isActive: true,
            };
            commitExamsUpdate([...examsList, created], `Jadwal "${created.name}" berhasil dibuat.`);
        }

        setExamForm(prev => ({
            ...prev,
            name: '',
            examToken: prev.requireToken ? generateExamToken(6) : '',
        }));
    };

    const handleCopyToken = (tokenValue) => {
        const clean = normalizeToken(tokenValue);
        if (!clean) {
            showToast('Belum ada kode token pada jadwal ini.', 'warning');
            return;
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard
                .writeText(clean)
                .then(() => showToast(`Token ${clean} disalin ke clipboard.`, 'info'))
                .catch(() => showToast(`Token aktif: ${clean}`, 'info'));
        } else {
            showToast(`Token aktif: ${clean}`, 'info');
        }
    };

    const handleRegenerateExamToken = (examId) => {
        if (typeof onResetExamToken === 'function') {
            onResetExamToken(examId);
            setTokenDrafts(prev => {
                const copy = { ...prev };
                delete copy[examId];
                return copy;
            });
            return;
        }
        const nextToken = generateExamToken(6);
        setTokenDrafts(prev => ({ ...prev, [examId]: nextToken }));
        const updated = examsList.map(ex =>
            ex.id === examId
                ? { ...ex, token: nextToken, examToken: nextToken, requireToken: true }
                : ex
        );
        commitExamsUpdate(updated, `Token sesi diperbarui: ${nextToken}`);
    };

    const handleDraftTokenInput = (examId, rawValue) => {
        const formatted = normalizeToken(rawValue);
        setTokenDrafts(prev => ({ ...prev, [examId]: formatted }));
    };

    const handleCommitExamTokenBlur = (examId) => {
        const exam = examsList.find(ex => ex.id === examId);
        if (!exam) return;

        const currentSaved = getEffectiveExamToken(exam);
        const draftVal = normalizeToken(tokenDrafts[examId] ?? currentSaved);
        if (draftVal === currentSaved) return;

        const updated = examsList.map(ex =>
            ex.id === examId
                ? {
                      ...ex,
                      token: draftVal || null,
                      examToken: draftVal || null,
                      requireToken: draftVal ? true : Boolean(ex.requireToken),
                  }
                : ex
        );
        commitExamsUpdate(updated, draftVal ? `Token disimpan: ${draftVal}` : 'Token dikosongkan.');
    };

    const handleToggleExamRequireToken = (examId) => {
        const updated = examsList.map(ex => {
            if (ex.id !== examId) return ex;
            const nextRequire = !(ex.requireToken ?? false);
            const currentToken = getEffectiveExamToken(ex);
            const nextToken = nextRequire ? (currentToken || generateExamToken(6)) : (currentToken || null);
            setTokenDrafts(prev => ({ ...prev, [examId]: nextToken || '' }));
            return { ...ex, requireToken: nextRequire, token: nextToken, examToken: nextToken };
        });
        commitExamsUpdate(updated, 'Pengaturan kewajiban token jadwal diperbarui.');
    };

    const handleToggleActiveStatus = (examId) => {
        if (typeof onToggleExamStatus === 'function') {
            onToggleExamStatus(examId);
            return;
        }
        const updated = examsList.map(ex =>
            ex.id === examId ? { ...ex, isActive: !(ex.isActive !== false) } : ex
        );
        commitExamsUpdate(updated, 'Status jadwal asesmen diperbarui.');
    };

    const handleDeleteExamItem = (exam) => {
        const confirmed = window.confirm(
            `Hapus jadwal asesmen "${exam.name}" beserta seluruh hasil pengerjaan siswa?`
        );
        if (!confirmed) return;

        if (typeof onDeleteExam === 'function') {
            onDeleteExam(exam.id);
            return;
        }
        const updated = examsList.filter(ex => ex.id !== exam.id);
        commitExamsUpdate(updated, `Jadwal "${exam.name}" dihapus.`);
    };

    // --- RESET UJIAN SISWA ---
    const handleResetStudentExamClick = async (result, rowKey) => {
        if (typeof onResetStudentExam !== 'function' || resettingRowKey === rowKey) return;

        const confirmed = window.confirm(
            `Reset status asesmen "${result.name}" milik ${result.studentName}? Nilai sebelumnya akan dihapus dan siswa dapat mengerjakan ulang.`
        );
        if (!confirmed) return;

        setResettingRowKey(rowKey);
        try {
            await onResetStudentExam(result.examId, result.studentName, result.studentUsername || null);
        } finally {
            setResettingRowKey(null);
        }
    };

    // --- EXPORT REKAP NILAI KE EXCEL (.xls) ---
    const handleExportResultsExcel = () => {
        if (filteredResults.length === 0) {
            showToast('Belum ada data nilai siswa untuk diekspor.', 'warning');
            return;
        }

        const tableRowsHtml = filteredResults
            .map((res, idx) => {
                const matchedExam = examsList.find(e => e.id === res.examId);
                const kkm = matchedExam?.kkm || 75;
                const isRemedi = Number(res.score) < kkm;
                const status = isRemedi ? 'REMEDI' : 'TUNTAS';

                const rowBg = isRemedi ? '#FEE2E2' : '#FFFFFF';
                const textColor = isRemedi ? '#B91C1C' : '#111827';
                const statusBg = isRemedi ? '#FCA5A5' : '#DCFCE7';
                const statusColor = isRemedi ? '#991B1B' : '#166534';

                return `
                    <tr style="background-color:${rowBg}; color:${textColor};">
                        <td style="border:1px solid #CBD5E1; padding:6px 10px; text-align:center;">${idx + 1}</td>
                        <td style="border:1px solid #CBD5E1; padding:6px 10px; font-weight:${isRemedi ? '700' : '400'};">${escapeHtml(res.studentName)}</td>
                        <td style="border:1px solid #CBD5E1; padding:6px 10px; text-align:center;">${escapeHtml(res.grade)}</td>
                        <td style="border:1px solid #CBD5E1; padding:6px 10px;">${escapeHtml(res.subject)}</td>
                        <td style="border:1px solid #CBD5E1; padding:6px 10px; text-align:center; font-weight:700;">${escapeHtml(res.score)}</td>
                        <td style="border:1px solid #CBD5E1; padding:6px 10px; text-align:center; font-weight:700; background-color:${statusBg}; color:${statusColor};">${status}</td>
                    </tr>
                `;
            })
            .join('');

        const excelHtml = `
            <html xmlns:o="urn:schemas-microsoft-com:office:office"
                  xmlns:x="urn:schemas-microsoft-com:office:excel"
                  xmlns="http://www.w3.org/TR/REC-html40">
            <head>
                <meta charset="UTF-8" />
                <!--[if gte mso 9]>
                <xml>
                    <x:ExcelWorkbook>
                        <x:ExcelWorksheets>
                            <x:ExcelWorksheet>
                                <x:Name>Rekap Nilai Siswa</x:Name>
                                <x:WorksheetOptions>
                                    <x:DisplayGridlines/>
                                </x:WorksheetOptions>
                            </x:ExcelWorksheet>
                        </x:ExcelWorksheets>
                    </x:ExcelWorkbook>
                </xml>
                <![endif]-->
                <style>
                    table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; font-size: 11pt; }
                    th { background-color: #1E293B; color: #FFFFFF; font-weight: 700; border: 1px solid #CBD5E1; padding: 8px 12px; text-align: center; }
                </style>
            </head>
            <body>
                <table>
                    <thead>
                        <tr>
                            <th style="width:45px;">No</th>
                            <th style="width:240px;">Nama Siswa</th>
                            <th style="width:70px;">Kelas</th>
                            <th style="width:210px;">Mapel</th>
                            <th style="width:100px;">Nilai Akhir</th>
                            <th style="width:110px;">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${tableRowsHtml}
                    </tbody>
                </table>
            </body>
            </html>
        `;

        const subjectLabel = resultFilterSubject === 'all'
            ? 'Semua_Mapel'
            : String(resultFilterSubject).replace(/[^a-zA-Z0-9_-]+/g, '_');
        const gradeLabel = resultFilterGrade === 'all'
            ? 'Semua_Kelas'
            : `Kelas_${resultFilterGrade}`;

        const blob = new Blob(['\ufeff', excelHtml], {
            type: 'application/vnd.ms-excel;charset=utf-8;',
        });
        const downloadUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = `Rekap_Nilai_${subjectLabel}_${gradeLabel}_${new Date().toISOString().slice(0, 10)}.xls`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(downloadUrl);

        showToast('Rekap Nilai Siswa berhasil diekspor (Status Remedi ditandai merah)!', 'success');
    };

    // --- BACKUP & RESTORE JSON ---
    const handleExportJsonBackup = () => {
        const backupData = {
            exportedAt: new Date().toISOString(),
            users: allUsers,
            examsList,
            completedExams: effectiveCompletedExams,
            bankSoal,
            subjectAssignments,
        };
        const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Backup_CBT_${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('File cadangan JSON berhasil diunduh!', 'success');
    };

    const handleImportJsonBackup = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (evt) => {
            try {
                const parsed = JSON.parse(evt.target.result);
                if (!parsed.users || !Array.isArray(parsed.users)) {
                    showToast('Format file backup JSON tidak valid.', 'error');
                    return;
                }
                if (
                    window.confirm(
                        'PERINGATAN! Restore akan menimpa seluruh data saat ini dengan isi file backup. Lanjutkan?'
                    )
                ) {
                    onRestoreBackup && onRestoreBackup(parsed);
                }
            } catch (err) {
                showToast('Gagal membaca file JSON.', 'error');
            }
        };
        reader.readAsText(file);
        e.target.value = null;
    };

    // --- AUTO-FILL FORM TAMBAH SISWA ---
    const handleAutoFillStudentCredential = () => {
        const usedUsernames = new Set(allUsers.map(u => u.username.toLowerCase()));
        const generatedUser = generateUniqueUsername(
            newStudentForm.name || 'siswa',
            newStudentForm.grade,
            usedUsernames
        );
        const generatedPass = generateUniquePassword(6);

        setNewStudentForm(prev => ({
            ...prev,
            username: generatedUser,
            password: generatedPass,
        }));
    };

    // --- TAMBAH SISWA MANUAL ---
    const handleAddStudent = (e) => {
        e.preventDefault();

        const trimmedName = newStudentForm.name.trim();
        let trimmedUsername = newStudentForm.username.trim().toLowerCase();
        let trimmedPassword = newStudentForm.password.trim();

        if (!trimmedName) {
            showToast('Nama lengkap siswa wajib diisi.', 'error');
            return;
        }

        const usedUsernames = new Set(allUsers.map(u => u.username.toLowerCase()));

        if (!trimmedUsername) {
            trimmedUsername = generateUniqueUsername(trimmedName, newStudentForm.grade, usedUsernames);
        } else if (usedUsernames.has(trimmedUsername)) {
            showToast(`Username "${trimmedUsername}" sudah digunakan!`, 'error');
            return;
        }

        if (!trimmedPassword) {
            trimmedPassword = generateUniquePassword(6);
        }

        const createdStudent = {
            id: generateUniqueId(),
            name: trimmedName,
            username: trimmedUsername,
            password: trimmedPassword,
            role: 'siswa',
            grade: Number(newStudentForm.grade),
        };

        onUpdateUsers([...allUsers, createdStudent]);
        showToast(
            `Siswa "${createdStudent.name}" ditambahkan (User: ${createdStudent.username} | Pass: ${createdStudent.password}).`,
            'success'
        );

        setNewStudentForm(prev => ({
            ...prev,
            name: '',
            username: '',
            password: '',
        }));
    };

    // --- AUTO-FILL FORM TAMBAH GURU ---
    const handleAutoFillTeacherCredential = () => {
        const usedUsernames = new Set(allUsers.map(u => u.username.toLowerCase()));
        const generatedUser = generateUniqueTeacherUsername(
            newTeacherForm.name || 'guru',
            usedUsernames
        );
        const generatedPass = generateUniquePassword(6);

        setNewTeacherForm(prev => ({
            ...prev,
            username: generatedUser,
            password: generatedPass,
        }));
    };

    // --- TAMBAH GURU MANUAL ---
    const handleAddTeacher = (e) => {
        e.preventDefault();

        const trimmedName = newTeacherForm.name.trim();
        let trimmedUsername = newTeacherForm.username.trim().toLowerCase();
        let trimmedPassword = newTeacherForm.password.trim();

        if (!trimmedName) {
            showToast('Nama lengkap & gelar guru wajib diisi.', 'error');
            return;
        }

        const usedUsernames = new Set(allUsers.map(u => u.username.toLowerCase()));

        if (!trimmedUsername) {
            trimmedUsername = generateUniqueTeacherUsername(trimmedName, usedUsernames);
        } else if (usedUsernames.has(trimmedUsername)) {
            showToast(`Username "${trimmedUsername}" sudah digunakan!`, 'error');
            return;
        }

        if (!trimmedPassword) {
            trimmedPassword = generateUniquePassword(6);
        }

        const createdTeacher = {
            id: generateUniqueId(),
            name: trimmedName,
            username: trimmedUsername,
            password: trimmedPassword,
            role: 'guru',
        };

        onUpdateUsers([...allUsers, createdTeacher]);
        showToast(
            `Akun Guru "${createdTeacher.name}" ditambahkan (User: ${createdTeacher.username} | Pass: ${createdTeacher.password}).`,
            'success'
        );
        setNewTeacherForm({ name: '', username: '', password: '' });
    };

    // --- UNDUH TEMPLATE EXCEL GURU ---
    const handleDownloadTeacherTemplate = () => {
        const rows = [
            ['No', 'Nama Lengkap & Gelar Guru', 'Username (Kosongkan = Otomatis Unik)', 'Password (Kosongkan = Otomatis Unik)'],
            [1, 'Ridhan Fauzi, S.Th.I', '', ''],
            [2, "Ahmad Syafi'i, S.Pd", '', ''],
        ];
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = [{ wch: 5 }, { wch: 32 }, { wch: 38 }, { wch: 38 }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Template Guru');
        XLSX.writeFile(wb, 'Template_Import_Guru.xlsx');
        showToast('Template Excel Guru berhasil diunduh!', 'info');
    };

    // --- UPLOAD EXCEL GURU ---
    const handleUploadTeachersExcel = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (evt) => {
            try {
                const data = new Uint8Array(evt.target.result);
                const wb = XLSX.read(data, { type: 'array' });
                const ws = wb.Sheets[wb.SheetNames[0]];
                const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });

                const usedUsernames = new Set(allUsers.map(u => u.username.toLowerCase()));
                const importedTeachers = [];

                rows.slice(1).forEach((row) => {
                    if (!row || !row[1]) return;
                    const teacherName = String(row[1]).trim();
                    if (!teacherName || teacherName.toLowerCase().includes('nama lengkap')) return;

                    const rawUsername = String(row[2] || '').trim().toLowerCase();
                    const finalUsername =
                        rawUsername && !usedUsernames.has(rawUsername)
                            ? (usedUsernames.add(rawUsername), rawUsername)
                            : generateUniqueTeacherUsername(teacherName, usedUsernames);

                    const rawPassword = String(row[3] || '').trim();
                    const finalPassword = rawPassword || generateUniquePassword(6);

                    importedTeachers.push({
                        id: generateUniqueId(),
                        name: teacherName,
                        username: finalUsername,
                        password: finalPassword,
                        role: 'guru',
                    });
                });

                if (importedTeachers.length > 0) {
                    onUpdateUsers([...allUsers, ...importedTeachers]);
                    showToast(
                        `${importedTeachers.length} guru berhasil diimpor dengan Username & Password unik!`,
                        'success'
                    );
                } else {
                    showToast('Tidak ada data guru valid ditemukan dalam file Excel.', 'warning');
                }
            } catch (err) {
                console.error(err);
                showToast('Gagal memproses file Excel guru.', 'error');
            }
        };
        reader.readAsArrayBuffer(file);
        e.target.value = null;
    };

    // --- ACAK ULANG USERNAME & PASSWORD SEMUA GURU ---
    const handleRegenerateAllTeacherCredentials = () => {
        if (teachersList.length === 0) {
            showToast('Belum ada data guru untuk diperbarui.', 'warning');
            return;
        }

        const confirmReset = window.confirm(
            `PERINGATAN! Tindakan ini akan mengubah USERNAME dan PASSWORD untuk semua (${teachersList.length}) guru menjadi kombinasi unik yang baru.\n\nPastikan Anda mengekspor daftar akun guru setelah ini. Lanjutkan?`
        );

        if (!confirmReset) return;

        const usedUsernames = new Set(
            allUsers.filter(u => u.role !== 'guru').map(u => u.username.toLowerCase())
        );

        const updatedUsers = allUsers.map(u => {
            if (u.role !== 'guru') return u;
            return {
                ...u,
                username: generateUniqueTeacherUsername(u.name, usedUsernames),
                password: generateUniquePassword(6),
            };
        });

        onUpdateUsers(updatedUsers);
        showToast(`Berhasil membuat username & password unik untuk ${teachersList.length} guru!`, 'success');
    };

    // --- EXPORT KARTU LOGIN GURU KE EXCEL ---
    const handleExportTeacherCredentials = () => {
        if (teachersList.length === 0) {
            showToast('Tidak ada data guru untuk diekspor.', 'warning');
            return;
        }

        const exportData = [...teachersList]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((t, index) => ({
                'No': index + 1,
                'Nama Guru': t.name,
                'Username': t.username,
                'Password': t.password,
            }));

        const ws = XLSX.utils.json_to_sheet(exportData);
        ws['!cols'] = [{ wch: 5 }, { wch: 35 }, { wch: 24 }, { wch: 16 }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Akun Login Guru');
        XLSX.writeFile(wb, `Akun_Login_Guru_${new Date().toISOString().slice(0, 10)}.xlsx`);
        showToast('Daftar Username & Password Guru berhasil diekspor ke Excel!', 'success');
    };

    // --- HAPUS PENGGUNA ---
    const handleDeleteUser = (targetUser) => {
        if (targetUser.role === 'admin') {
            showToast('Akun Super Admin tidak dapat dihapus.', 'warning');
            return;
        }
        if (window.confirm(`Yakin ingin menghapus akun "${targetUser.name}" (${targetUser.username})?`)) {
            onUpdateUsers(allUsers.filter(u => u.id !== targetUser.id));
            showToast(`Akun "${targetUser.name}" berhasil dihapus.`, 'error');
        }
    };

    // --- ACAK ULANG USERNAME & PASSWORD SEMUA SISWA ---
    const handleRegenerateAllStudentCredentials = () => {
        if (studentsList.length === 0) {
            showToast('Belum ada data siswa untuk diperbarui.', 'warning');
            return;
        }

        const confirmReset = window.confirm(
            `PERINGATAN! Tindakan ini akan mengubah USERNAME dan PASSWORD untuk semua (${studentsList.length}) siswa menjadi kombinasi unik yang baru.\n\nPastikan Anda mengunduh Kartu Login Excel setelah ini. Lanjutkan?`
        );

        if (!confirmReset) return;

        const usedUsernames = new Set(
            allUsers.filter(u => u.role !== 'siswa').map(u => u.username.toLowerCase())
        );

        const updatedUsers = allUsers.map(u => {
            if (u.role !== 'siswa') return u;
            return {
                ...u,
                username: generateUniqueUsername(u.name, u.grade, usedUsernames),
                password: generateUniquePassword(6),
            };
        });

        onUpdateUsers(updatedUsers);
        showToast(`Berhasil membuat username & password unik untuk ${studentsList.length} siswa!`, 'success');
    };

    // --- EXPORT KARTU LOGIN SISWA KE EXCEL ---
    const handleExportStudentCredentials = () => {
        if (studentsList.length === 0) {
            showToast('Tidak ada data siswa untuk diekspor.', 'warning');
            return;
        }

        const wb = XLSX.utils.book_new();

        const allData = [...studentsList]
            .sort((a, b) => Number(a.grade) - Number(b.grade) || a.name.localeCompare(b.name))
            .map((s, index) => ({
                'No': index + 1,
                'Nama Siswa': s.name,
                'Kelas': s.grade,
                'Username': s.username,
                'Password': s.password,
            }));

        const wsAll = XLSX.utils.json_to_sheet(allData);
        wsAll['!cols'] = [{ wch: 5 }, { wch: 32 }, { wch: 8 }, { wch: 20 }, { wch: 15 }];
        XLSX.utils.book_append_sheet(wb, wsAll, 'Semua Siswa');

        GRADES.forEach(grade => {
            const gradeStudents = studentsList
                .filter(s => Number(s.grade) === Number(grade))
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((s, index) => ({
                    'No': index + 1,
                    'Nama Siswa': s.name,
                    'Kelas': s.grade,
                    'Username': s.username,
                    'Password': s.password,
                }));

            if (gradeStudents.length > 0) {
                const wsGrade = XLSX.utils.json_to_sheet(gradeStudents);
                wsGrade['!cols'] = [{ wch: 5 }, { wch: 32 }, { wch: 8 }, { wch: 20 }, { wch: 15 }];
                XLSX.utils.book_append_sheet(wb, wsGrade, `Kelas ${grade}`);
            }
        });

        XLSX.writeFile(wb, `Kartu_Login_Siswa_${new Date().toISOString().slice(0, 10)}.xlsx`);
        showToast('Kartu Login Siswa (terpisah per sheet kelas) berhasil diekspor ke Excel!', 'success');
    };

    // --- UNDUH TEMPLATE EXCEL SISWA ---
    const handleDownloadStudentTemplate = () => {
        const rows = [
            ['No', 'Nama Lengkap', 'Kelas (7/8/9)', 'Username (Kosongkan = Otomatis Unik)', 'Password (Kosongkan = Otomatis Unik)'],
            [1, 'Ahmad Fauzan', 7, '', ''],
            [2, 'Nabila Putri', 8, '', ''],
        ];
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = [{ wch: 5 }, { wch: 28 }, { wch: 14 }, { wch: 36 }, { wch: 36 }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Template Siswa');
        XLSX.writeFile(wb, 'Template_Import_Siswa.xlsx');
        showToast('Template Excel Siswa berhasil diunduh!', 'info');
    };

    // --- UPLOAD EXCEL SISWA ---
    const handleUploadStudentsExcel = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (evt) => {
            try {
                const data = new Uint8Array(evt.target.result);
                const wb = XLSX.read(data, { type: 'array' });
                const ws = wb.Sheets[wb.SheetNames[0]];
                const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });

                const usedUsernames = new Set(allUsers.map(u => u.username.toLowerCase()));
                const importedStudents = [];

                rows.slice(1).forEach((row) => {
                    if (!row || !row[1]) return;
                    const studentName = String(row[1]).trim();
                    if (!studentName || studentName.toLowerCase().includes('nama lengkap')) return;

                    const parsedGrade = parseInt(row[2], 10);
                    const studentGrade = GRADES.includes(parsedGrade) ? parsedGrade : 7;

                    const rawUsername = String(row[3] || '').trim().toLowerCase();
                    const finalUsername =
                        rawUsername && !usedUsernames.has(rawUsername)
                            ? (usedUsernames.add(rawUsername), rawUsername)
                            : generateUniqueUsername(studentName, studentGrade, usedUsernames);

                    const rawPassword = String(row[4] || '').trim();
                    const finalPassword = rawPassword || generateUniquePassword(6);

                    importedStudents.push({
                        id: generateUniqueId(),
                        name: studentName,
                        username: finalUsername,
                        password: finalPassword,
                        role: 'siswa',
                        grade: studentGrade,
                    });
                });

                if (importedStudents.length > 0) {
                    onUpdateUsers([...allUsers, ...importedStudents]);
                    showToast(
                        `${importedStudents.length} siswa berhasil diimpor dengan Username & Password unik!`,
                        'success'
                    );
                } else {
                    showToast('Tidak ada data siswa valid ditemukan dalam file Excel.', 'warning');
                }
            } catch (err) {
                console.error(err);
                showToast('Gagal memproses file Excel siswa.', 'error');
            }
        };
        reader.readAsArrayBuffer(file);
        e.target.value = null;
    };

    // --- PENUGASAN GURU & MATA PELAJARAN ---
    const handleAddAssignment = (e) => {
        e.preventDefault();
        if (!assignmentForm.teacherId) {
            showToast('Pilih guru terlebih dahulu.', 'warning');
            return;
        }

        const isDuplicate = subjectAssignments.some(
            a =>
                Number(a.teacherId) === Number(assignmentForm.teacherId) &&
                a.subject === assignmentForm.subject &&
                Number(a.grade) === Number(assignmentForm.grade)
        );

        if (isDuplicate) {
            showToast('Penugasan mata pelajaran & kelas tersebut sudah terdaftar untuk guru ini.', 'warning');
            return;
        }

        const newAssignment = {
            id: generateUniqueId(),
            teacherId: Number(assignmentForm.teacherId),
            subject: assignmentForm.subject,
            grade: Number(assignmentForm.grade),
        };

        onUpdateAssignments([...subjectAssignments, newAssignment]);
        showToast('Penugasan mata pelajaran berhasil ditambahkan!', 'success');
    };

    const handleDeleteAssignment = (id) => {
        onUpdateAssignments(subjectAssignments.filter(a => a.id !== id));
        showToast('Penugasan mata pelajaran dihapus.', 'info');
    };

    return (
        <div className="admin-page-wrapper">
            <div className="admin-dashboard">
                {/* HEADER */}
                <header className="dashboard-header">
                    <div>
                        <h2>Dashboard Administrator</h2>
                        <p className="header-subtitle">
                            Manajemen Akun Siswa, Guru, Pengampu Mapel, Jadwal Asesmen, Bank Soal &amp; Riwayat Nilai
                        </p>
                    </div>
                    <div className="user-info">
                        <button
                            type="button"
                            onClick={handleExportJsonBackup}
                            className="admin-btn btn-secondary"
                            style={{ padding: '7px 12px', fontSize: '0.82rem' }}
                        >
                            Backup (.json)
                        </button>
                        <label
                            htmlFor="restore-json-input"
                            className="admin-btn btn-info"
                            style={{ padding: '7px 12px', fontSize: '0.82rem', margin: 0 }}
                        >
                            Restore (.json)
                        </label>
                        <input
                            id="restore-json-input"
                            type="file"
                            accept=".json"
                            onChange={handleImportJsonBackup}
                            style={{ display: 'none' }}
                        />
                        <span>
                            Selamat datang, <strong>{user.name}</strong>
                        </span>
                        <button onClick={onLogout} className="logout-btn">
                            Logout
                        </button>
                    </div>
                </header>

                {/* STATISTIK RINGKAS */}
                <div className="admin-stats-grid">
                    <div className="admin-stat-card">
                        <span className="stat-label">Total Siswa</span>
                        <strong className="stat-value">{studentsList.length}</strong>
                        <small className="stat-sub">
                            Kls 7: {studentsList.filter(s => Number(s.grade) === 7).length} &bull;{' '}
                            Kls 8: {studentsList.filter(s => Number(s.grade) === 8).length} &bull;{' '}
                            Kls 9: {studentsList.filter(s => Number(s.grade) === 9).length}
                        </small>
                    </div>
                    <div className="admin-stat-card">
                        <span className="stat-label">Total Guru</span>
                        <strong className="stat-value">{teachersList.length}</strong>
                        <small className="stat-sub">{subjectAssignments.length} Penugasan Mapel</small>
                    </div>
                    <div className="admin-stat-card">
                        <span className="stat-label">Jadwal Asesmen</span>
                        <strong className="stat-value">{examsList.length}</strong>
                        <small className="stat-sub">
                            Aktif: {examsList.filter(ex => ex.isActive !== false).length}
                        </small>
                    </div>
                    <div className="admin-stat-card">
                        <span className="stat-label">Total Bank Soal</span>
                        <strong className="stat-value">{bankSoal.length}</strong>
                        <small className="stat-sub">Tersimpan di Sistem</small>
                    </div>
                </div>

                {/* NAVIGASI TAB */}
                <div className="admin-nav-tabs">
                    <button
                        className={activeTab === 'students' ? 'active' : ''}
                        onClick={() => setActiveTab('students')}
                    >
                        Data &amp; Akun Siswa ({studentsList.length})
                    </button>
                    <button
                        className={activeTab === 'teachers' ? 'active' : ''}
                        onClick={() => setActiveTab('teachers')}
                    >
                        Data Guru ({teachersList.length})
                    </button>
                    <button
                        className={activeTab === 'assignments' ? 'active' : ''}
                        onClick={() => setActiveTab('assignments')}
                    >
                        Penugasan Mapel ({subjectAssignments.length})
                    </button>
                    <button
                        className={activeTab === 'exams' ? 'active' : ''}
                        onClick={() => setActiveTab('exams')}
                    >
                        Manajemen Ujian ({examsList.length})
                    </button>
                    <button
                        className={activeTab === 'tokens' ? 'active' : ''}
                        onClick={() => setActiveTab('tokens')}
                    >
                        Token Ujian ({examsList.length})
                    </button>
                    <button
                        className={activeTab === 'banksoal' ? 'active' : ''}
                        onClick={() => setActiveTab('banksoal')}
                    >
                        Import &amp; Bank Soal ({bankSoal.length})
                    </button>
                    <button
                        className={activeTab === 'results' ? 'active' : ''}
                        onClick={() => setActiveTab('results')}
                    >
                        Riwayat Nilai ({filteredResults.length})
                    </button>
                </div>

                {/* KONTEN UTAMA */}
                <div className="dashboard-content">
                    {/* === TAB 1: DATA & AKUN SISWA === */}
                    {activeTab === 'students' && (
                        <div>
                            <div className="admin-toolbar">
                                <div className="toolbar-group">
                                    <button
                                        type="button"
                                        onClick={handleDownloadStudentTemplate}
                                        className="admin-btn btn-secondary"
                                    >
                                        Unduh Template (.xlsx)
                                    </button>

                                    <label htmlFor="upload-students-excel" className="admin-btn btn-info">
                                        Import Siswa Excel
                                    </label>
                                    <input
                                        id="upload-students-excel"
                                        type="file"
                                        accept=".xlsx, .xls, .csv"
                                        onChange={handleUploadStudentsExcel}
                                        style={{ display: 'none' }}
                                    />

                                    <button
                                        type="button"
                                        onClick={handleRegenerateAllStudentCredentials}
                                        className="admin-btn btn-warning"
                                    >
                                        Acak Ulang User &amp; Pass Siswa
                                    </button>
                                </div>

                                <button
                                    type="button"
                                    onClick={handleExportStudentCredentials}
                                    className="admin-btn btn-success"
                                >
                                    Export Kartu Login (.xlsx)
                                </button>
                            </div>

                            {/* FORM TAMBAH SISWA */}
                            <div className="admin-card-box">
                                <h4>Tambah Siswa Baru</h4>
                                <form onSubmit={handleAddStudent}>
                                    <div className="form-grid-4">
                                        <div className="form-field">
                                            <label>Nama Lengkap Siswa</label>
                                            <input
                                                type="text"
                                                placeholder="Contoh: Della Ana Puspitasari"
                                                value={newStudentForm.name}
                                                onChange={(e) =>
                                                    setNewStudentForm({ ...newStudentForm, name: e.target.value })
                                                }
                                                required
                                            />
                                        </div>

                                        <div className="form-field">
                                            <label>Kelas</label>
                                            <select
                                                value={newStudentForm.grade}
                                                onChange={(e) =>
                                                    setNewStudentForm({
                                                        ...newStudentForm,
                                                        grade: parseInt(e.target.value, 10),
                                                    })
                                                }
                                            >
                                                {GRADES.map(g => (
                                                    <option key={g} value={g}>Kelas {g}</option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="form-field">
                                            <label>Username (Opsional)</label>
                                            <input
                                                type="text"
                                                placeholder="Kosongkan = otomatis unik"
                                                value={newStudentForm.username}
                                                onChange={(e) =>
                                                    setNewStudentForm({ ...newStudentForm, username: e.target.value })
                                                }
                                            />
                                        </div>

                                        <div className="form-field">
                                            <label>Password (Opsional)</label>
                                            <input
                                                type="text"
                                                placeholder="Kosongkan = otomatis unik"
                                                value={newStudentForm.password}
                                                onChange={(e) =>
                                                    setNewStudentForm({ ...newStudentForm, password: e.target.value })
                                                }
                                            />
                                        </div>
                                    </div>

                                    <div className="form-actions-row">
                                        <button
                                            type="button"
                                            onClick={handleAutoFillStudentCredential}
                                            className="admin-btn btn-secondary"
                                        >
                                            Generate Username &amp; Password Unik
                                        </button>
                                        <button type="submit" className="admin-btn btn-primary">
                                            + Simpan Siswa
                                        </button>
                                    </div>
                                </form>
                            </div>

                            {/* FILTER & PENCARIAN SISWA */}
                            <div className="admin-filter-bar">
                                <select
                                    value={gradeFilter}
                                    onChange={(e) => setGradeFilter(e.target.value)}
                                >
                                    <option value="all">Semua Kelas ({studentsList.length})</option>
                                    {GRADES.map(g => (
                                        <option key={g} value={g}>
                                            Kelas {g} ({studentsList.filter(s => Number(s.grade) === g).length})
                                        </option>
                                    ))}
                                </select>

                                <input
                                    type="text"
                                    placeholder="Cari nama atau username siswa..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                />
                            </div>

                            {/* TABEL DAFTAR SISWA */}
                            <div className="table-responsive">
                                <table className="admin-data-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: '55px' }}>No.</th>
                                            <th>Nama Siswa</th>
                                            <th style={{ width: '110px' }}>Kelas</th>
                                            <th>Username</th>
                                            <th>Password</th>
                                            <th style={{ width: '100px' }}>Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredStudents.map((s, idx) => (
                                            <tr key={s.id}>
                                                <td>{idx + 1}</td>
                                                <td><strong>{s.name}</strong></td>
                                                <td>
                                                    <span className="grade-badge">Kelas {s.grade}</span>
                                                </td>
                                                <td><code className="cred-code">{s.username}</code></td>
                                                <td><code className="cred-code">{s.password}</code></td>
                                                <td>
                                                    <button
                                                        type="button"
                                                        className="delete-btn"
                                                        onClick={() => handleDeleteUser(s)}
                                                    >
                                                        Hapus
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {filteredStudents.length === 0 && (
                                <p className="empty-state-msg">Tidak ada data siswa yang cocok dengan filter.</p>
                            )}
                        </div>
                    )}

                    {/* === TAB 2: DATA GURU === */}
                    {activeTab === 'teachers' && (
                        <div>
                            <div className="admin-toolbar">
                                <div className="toolbar-group">
                                    <button
                                        type="button"
                                        onClick={handleDownloadTeacherTemplate}
                                        className="admin-btn btn-secondary"
                                    >
                                        Unduh Template Guru (.xlsx)
                                    </button>

                                    <label htmlFor="upload-teachers-excel" className="admin-btn btn-info">
                                        Import Guru Excel
                                    </label>
                                    <input
                                        id="upload-teachers-excel"
                                        type="file"
                                        accept=".xlsx, .xls, .csv"
                                        onChange={handleUploadTeachersExcel}
                                        style={{ display: 'none' }}
                                    />

                                    <button
                                        type="button"
                                        onClick={handleRegenerateAllTeacherCredentials}
                                        className="admin-btn btn-warning"
                                    >
                                        Acak Ulang User &amp; Pass Guru
                                    </button>
                                </div>

                                <button
                                    type="button"
                                    onClick={handleExportTeacherCredentials}
                                    className="admin-btn btn-success"
                                >
                                    Export Akun Guru (.xlsx)
                                </button>
                            </div>

                            <div className="admin-card-box">
                                <h4>Tambah Akun Guru Baru</h4>
                                <form onSubmit={handleAddTeacher}>
                                    <div className="form-grid-3">
                                        <div className="form-field">
                                            <label>Nama Lengkap &amp; Gelar Guru</label>
                                            <input
                                                type="text"
                                                placeholder="Contoh: Ridhan Fauzi, S.Th.I"
                                                value={newTeacherForm.name}
                                                onChange={(e) =>
                                                    setNewTeacherForm({ ...newTeacherForm, name: e.target.value })
                                                }
                                                required
                                            />
                                        </div>
                                        <div className="form-field">
                                            <label>Username Login (Opsional)</label>
                                            <input
                                                type="text"
                                                placeholder="Kosongkan = otomatis unik"
                                                value={newTeacherForm.username}
                                                onChange={(e) =>
                                                    setNewTeacherForm({ ...newTeacherForm, username: e.target.value })
                                                }
                                            />
                                        </div>
                                        <div className="form-field">
                                            <label>Password Login (Opsional)</label>
                                            <input
                                                type="text"
                                                placeholder="Kosongkan = otomatis unik"
                                                value={newTeacherForm.password}
                                                onChange={(e) =>
                                                    setNewTeacherForm({ ...newTeacherForm, password: e.target.value })
                                                }
                                            />
                                        </div>
                                    </div>
                                    <div className="form-actions-row">
                                        <button
                                            type="button"
                                            onClick={handleAutoFillTeacherCredential}
                                            className="admin-btn btn-secondary"
                                        >
                                            Generate Username &amp; Password Unik
                                        </button>
                                        <button type="submit" className="admin-btn btn-primary">
                                            + Simpan Akun Guru
                                        </button>
                                    </div>
                                </form>
                            </div>

                            <div className="admin-filter-bar">
                                <input
                                    type="text"
                                    placeholder="Cari nama atau username guru..."
                                    value={teacherSearchQuery}
                                    onChange={(e) => setTeacherSearchQuery(e.target.value)}
                                />
                            </div>

                            <div className="table-responsive">
                                <table className="admin-data-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: '55px' }}>No.</th>
                                            <th>Nama Guru</th>
                                            <th>Username</th>
                                            <th>Password</th>
                                            <th style={{ width: '100px' }}>Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredTeachers.map((t, idx) => (
                                            <tr key={t.id}>
                                                <td>{idx + 1}</td>
                                                <td><strong>{t.name}</strong></td>
                                                <td><code className="cred-code">{t.username}</code></td>
                                                <td><code className="cred-code">{t.password}</code></td>
                                                <td>
                                                    <button
                                                        type="button"
                                                        className="delete-btn"
                                                        onClick={() => handleDeleteUser(t)}
                                                    >
                                                        Hapus
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {filteredTeachers.length === 0 && (
                                <p className="empty-state-msg">Tidak ada data guru yang cocok dengan pencarian.</p>
                            )}
                        </div>
                    )}

                    {/* === TAB 3: PENUGASAN MATA PELAJARAN === */}
                    {activeTab === 'assignments' && (
                        <div>
                            <div className="admin-card-box">
                                <h4>Tetapkan Guru Pengampu Mata Pelajaran</h4>
                                <form onSubmit={handleAddAssignment}>
                                    <div className="form-grid-3">
                                        <div className="form-field">
                                            <label>Pilih Guru</label>
                                            <select
                                                value={assignmentForm.teacherId}
                                                onChange={(e) =>
                                                    setAssignmentForm({ ...assignmentForm, teacherId: e.target.value })
                                                }
                                                required
                                            >
                                                <option value="">-- Pilih Guru --</option>
                                                {teachersList.map(t => (
                                                    <option key={t.id} value={t.id}>
                                                        {t.name}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="form-field">
                                            <label>Mata Pelajaran</label>
                                            <select
                                                value={assignmentForm.subject}
                                                onChange={(e) =>
                                                    setAssignmentForm({ ...assignmentForm, subject: e.target.value })
                                                }
                                            >
                                                {renderSubjectOptions()}
                                            </select>
                                        </div>

                                        <div className="form-field">
                                            <label>Kelas</label>
                                            <select
                                                value={assignmentForm.grade}
                                                onChange={(e) =>
                                                    setAssignmentForm({
                                                        ...assignmentForm,
                                                        grade: parseInt(e.target.value, 10),
                                                    })
                                                }
                                            >
                                                {GRADES.map(g => (
                                                    <option key={g} value={g}>Kelas {g}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                    <div className="form-actions-row">
                                        <button type="submit" className="admin-btn btn-primary">
                                            + Tambahkan Penugasan
                                        </button>
                                    </div>
                                </form>
                            </div>

                            <div className="table-responsive" style={{ marginTop: '20px' }}>
                                <table className="admin-data-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: '55px' }}>No.</th>
                                            <th>Nama Guru</th>
                                            <th>Mata Pelajaran</th>
                                            <th style={{ width: '110px' }}>Kelas</th>
                                            <th style={{ width: '100px' }}>Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {subjectAssignments.map((a, idx) => {
                                            const teacher = teachersList.find(
                                                t => Number(t.id) === Number(a.teacherId)
                                            );
                                            return (
                                                <tr key={a.id}>
                                                    <td>{idx + 1}</td>
                                                    <td>
                                                        <strong>
                                                            {teacher ? teacher.name : 'Guru Tidak Ditemukan'}
                                                        </strong>
                                                    </td>
                                                    <td>{a.subject}</td>
                                                    <td>
                                                        <span className="grade-badge">Kelas {a.grade}</span>
                                                    </td>
                                                    <td>
                                                        <button
                                                            type="button"
                                                            className="delete-btn"
                                                            onClick={() => handleDeleteAssignment(a.id)}
                                                        >
                                                            Hapus
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            {subjectAssignments.length === 0 && (
                                <p className="empty-state-msg">Belum ada penugasan mata pelajaran.</p>
                            )}
                        </div>
                    )}

                    {/* === TAB 4: MANAJEMEN UJIAN (BUAT JADWAL & PANTAU TOKEN) === */}
                    {activeTab === 'exams' && (
                        <div>
                            <div className="admin-card-box">
                                <h4>Buat Jadwal Asesmen Baru</h4>
                                <form onSubmit={handleCreateExamFromAdmin}>
                                    <div className="form-grid-3">
                                        <div className="form-field">
                                            <label>Nama Asesmen / Ujian</label>
                                            <input
                                                type="text"
                                                placeholder="Contoh: Asesmen Sumatif Akhir Semester"
                                                value={examForm.name}
                                                onChange={(e) => setExamForm({ ...examForm, name: e.target.value })}
                                                required
                                            />
                                        </div>

                                        <div className="form-field">
                                            <label>Mata Pelajaran</label>
                                            <select
                                                value={examForm.subject}
                                                onChange={(e) => setExamForm({ ...examForm, subject: e.target.value })}
                                            >
                                                {renderSubjectOptions()}
                                            </select>
                                        </div>

                                        <div className="form-field">
                                            <label>Kelas</label>
                                            <select
                                                value={examForm.grade}
                                                onChange={(e) =>
                                                    setExamForm({ ...examForm, grade: parseInt(e.target.value, 10) })
                                                }
                                            >
                                                {GRADES.map(g => (
                                                    <option key={g} value={g}>Kelas {g}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>

                                    <div className="form-grid-3" style={{ marginTop: '12px' }}>
                                        <div className="form-field">
                                            <label>Jumlah Soal Tampil</label>
                                            <input
                                                type="number"
                                                min="1"
                                                max="100"
                                                value={examForm.totalQuestions}
                                                onChange={(e) => setExamForm({ ...examForm, totalQuestions: e.target.value })}
                                                required
                                            />
                                        </div>

                                        <div className="form-field">
                                            <label>Durasi (Menit)</label>
                                            <input
                                                type="number"
                                                min="1"
                                                max="240"
                                                value={examForm.timeLimitMinutes}
                                                onChange={(e) => setExamForm({ ...examForm, timeLimitMinutes: e.target.value })}
                                                required
                                            />
                                        </div>

                                        <div className="form-field">
                                            <label>Nilai KKM (Min. 70)</label>
                                            <input
                                                type="number"
                                                min="70"
                                                max="100"
                                                value={examForm.kkm}
                                                onChange={(e) => setExamForm({ ...examForm, kkm: e.target.value })}
                                                required
                                            />
                                        </div>
                                    </div>

                                    <div
                                        style={{
                                            display: 'flex',
                                            flexWrap: 'wrap',
                                            gap: '18px',
                                            marginTop: '14px',
                                            alignItems: 'center',
                                        }}
                                    >
                                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                                            <input
                                                type="checkbox"
                                                checked={examForm.shuffleQuestions}
                                                onChange={(e) =>
                                                    setExamForm({ ...examForm, shuffleQuestions: e.target.checked })
                                                }
                                            />
                                            <span>Acak Urutan Soal</span>
                                        </label>

                                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                                            <input
                                                type="checkbox"
                                                checked={examForm.shuffleOptions}
                                                onChange={(e) =>
                                                    setExamForm({ ...examForm, shuffleOptions: e.target.checked })
                                                }
                                            />
                                            <span>Acak Pilihan Jawaban</span>
                                        </label>

                                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                                            <input
                                                type="checkbox"
                                                checked={examForm.requireToken}
                                                onChange={(e) => handleToggleFormRequireToken(e.target.checked)}
                                            />
                                            <span>Wajibkan Token Ujian</span>
                                        </label>

                                        {examForm.requireToken && (
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                                <input
                                                    type="text"
                                                    maxLength={12}
                                                    value={examForm.examToken}
                                                    onChange={(e) =>
                                                        setExamForm({
                                                            ...examForm,
                                                            examToken: normalizeToken(e.target.value),
                                                        })
                                                    }
                                                    placeholder="TOKEN"
                                                    style={{
                                                        width: '130px',
                                                        textAlign: 'center',
                                                        fontWeight: 700,
                                                        letterSpacing: '0.16em',
                                                        textTransform: 'uppercase',
                                                    }}
                                                />
                                                <button
                                                    type="button"
                                                    className="admin-btn btn-secondary"
                                                    style={{ padding: '7px 12px', fontSize: '0.82rem' }}
                                                    onClick={() =>
                                                        setExamForm(prev => ({
                                                            ...prev,
                                                            examToken: generateExamToken(6),
                                                        }))
                                                    }
                                                >
                                                    Generate Token
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    <div className="form-actions-row">
                                        <button type="submit" className="admin-btn btn-primary">
                                            + Terbitkan Jadwal Asesmen
                                        </button>
                                    </div>
                                </form>
                            </div>

                            <div className="admin-filter-bar">
                                <select
                                    value={examFilterGrade}
                                    onChange={(e) => setExamFilterGrade(e.target.value)}
                                >
                                    <option value="all">Semua Kelas ({examsList.length})</option>
                                    {GRADES.map(g => (
                                        <option key={g} value={g}>Kelas {g}</option>
                                    ))}
                                </select>

                                <input
                                    type="text"
                                    placeholder="Cari nama ujian, mapel, atau kode token..."
                                    value={examSearchQuery}
                                    onChange={(e) => setExamSearchQuery(e.target.value)}
                                />
                            </div>

                            <div className="table-responsive">
                                <table className="admin-data-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: '50px' }}>No.</th>
                                            <th>Asesmen &amp; Mapel</th>
                                            <th style={{ width: '95px' }}>Kelas</th>
                                            <th style={{ width: '135px' }}>Soal / Durasi</th>
                                            <th style={{ width: '175px' }}>Pemantauan Token</th>
                                            <th style={{ width: '100px' }}>Status</th>
                                            <th style={{ width: '215px' }}>Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredExams.map((exam, idx) => {
                                            const tokenCode = getEffectiveExamToken(exam);
                                            const isTokenRequired = Boolean(exam.requireToken);
                                            const isActive = exam.isActive !== false;
                                            const soalTersedia = bankSoal.filter(
                                                q => q.subject === exam.subject && Number(q.grade) === Number(exam.grade)
                                            ).length;

                                            return (
                                                <tr key={exam.id}>
                                                    <td>{idx + 1}</td>
                                                    <td>
                                                        <strong>{exam.name}</strong>
                                                        <div style={{ fontSize: '0.82rem', opacity: 0.8 }}>{exam.subject}</div>
                                                    </td>
                                                    <td>
                                                        <span className="grade-badge">Kelas {exam.grade}</span>
                                                    </td>
                                                    <td>
                                                        <div>
                                                            {exam.totalQuestions} Soal <small>(Bank: {soalTersedia})</small>
                                                        </div>
                                                        <small>{Math.round((Number(exam.timeLimit) || 0) / 60)} Menit</small>
                                                    </td>
                                                    <td>
                                                        {tokenCode ? (
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                                <code className="cred-code">{tokenCode}</code>
                                                                <button
                                                                    type="button"
                                                                    className="admin-btn btn-secondary"
                                                                    style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                                                                    onClick={() => handleCopyToken(tokenCode)}
                                                                >
                                                                    Salin
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <span style={{ fontSize: '0.82rem', opacity: 0.75 }}>
                                                                {isTokenRequired ? 'Belum ada token' : 'Tanpa Token'}
                                                            </span>
                                                        )}
                                                        <div style={{ fontSize: '0.75rem', marginTop: '3px', opacity: 0.8 }}>
                                                            Mode: {isTokenRequired ? 'Wajib Token' : 'Opsional / Bebas'}
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <strong>{isActive ? 'Aktif' : 'Non-aktif'}</strong>
                                                    </td>
                                                    <td>
                                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                                            <button
                                                                type="button"
                                                                className="admin-btn btn-secondary"
                                                                style={{ padding: '6px 9px', fontSize: '0.78rem' }}
                                                                onClick={() => handleRegenerateExamToken(exam.id)}
                                                            >
                                                                Reset Token
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="admin-btn btn-info"
                                                                style={{ padding: '6px 9px', fontSize: '0.78rem' }}
                                                                onClick={() => handleToggleActiveStatus(exam.id)}
                                                            >
                                                                {isActive ? 'Non-aktifkan' : 'Aktifkan'}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="delete-btn"
                                                                onClick={() => handleDeleteExamItem(exam)}
                                                            >
                                                                Hapus
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            {filteredExams.length === 0 && (
                                <p className="empty-state-msg">Belum ada jadwal asesmen yang sesuai dengan filter.</p>
                            )}
                        </div>
                    )}

                    {/* === TAB 5: TOKEN UJIAN === */}
                    {activeTab === 'tokens' && (
                        <div>
                            <div className="admin-card-box">
                                <h4>Pengaturan Token Sesi Ujian</h4>
                                <p className="header-subtitle" style={{ marginBottom: 0 }}>
                                    Atur token otomatis atau manual per jadwal asesmen (klik di luar kolom atau tekan Enter untuk menyimpan).
                                </p>
                            </div>

                            <div className="table-responsive" style={{ marginTop: '18px' }}>
                                <table className="admin-data-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: '55px' }}>No.</th>
                                            <th>Nama Asesmen &amp; Mapel</th>
                                            <th style={{ width: '100px' }}>Kelas</th>
                                            <th style={{ width: '130px' }}>Wajib Token</th>
                                            <th style={{ width: '210px', textAlign: 'center' }}>Token Sesi</th>
                                            <th style={{ width: '220px' }}>Aksi Token</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {examsList.map((exam, idx) => {
                                            const isRequired = Boolean(exam.requireToken);
                                            const draftToken = tokenDrafts[exam.id] ?? getEffectiveExamToken(exam);
                                            return (
                                                <tr key={exam.id}>
                                                    <td>{idx + 1}</td>
                                                    <td>
                                                        <strong>{exam.name}</strong>
                                                        <div style={{ fontSize: '0.82rem', opacity: 0.8 }}>{exam.subject}</div>
                                                    </td>
                                                    <td>
                                                        <span className="grade-badge">Kelas {exam.grade}</span>
                                                    </td>
                                                    <td>
                                                        <strong>{isRequired ? 'Wajib (Aktif)' : 'Tidak Wajib'}</strong>
                                                    </td>
                                                    <td style={{ textAlign: 'center' }}>
                                                        <input
                                                            type="text"
                                                            value={draftToken}
                                                            onChange={(e) => handleDraftTokenInput(exam.id, e.target.value)}
                                                            onBlur={() => handleCommitExamTokenBlur(exam.id)}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter') {
                                                                    e.preventDefault();
                                                                    e.currentTarget.blur();
                                                                }
                                                            }}
                                                            placeholder="TOKEN"
                                                            maxLength={12}
                                                            style={{
                                                                width: '100%',
                                                                maxWidth: '175px',
                                                                textAlign: 'center',
                                                                fontWeight: 700,
                                                                letterSpacing: '0.18em',
                                                                textTransform: 'uppercase',
                                                                margin: '0 auto',
                                                            }}
                                                        />
                                                    </td>
                                                    <td>
                                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                                            <button
                                                                type="button"
                                                                className="admin-btn btn-secondary"
                                                                style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                                                                onClick={() => handleRegenerateExamToken(exam.id)}
                                                            >
                                                                Acak Ulang
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="admin-btn btn-info"
                                                                style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                                                                onClick={() => handleToggleExamRequireToken(exam.id)}
                                                            >
                                                                {isRequired ? 'Nonaktifkan' : 'Aktifkan'}
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            {examsList.length === 0 && (
                                <p className="empty-state-msg">Belum ada jadwal ujian yang tersedia.</p>
                            )}
                        </div>
                    )}

                    {/* === TAB 6: IMPORT & BANK SOAL === */}
                    {activeTab === 'banksoal' && (
                        <div>
                            <div className="admin-toolbar">
                                <div className="toolbar-group">
                                    <select
                                        value={selectedSubject}
                                        onChange={(e) => {
                                            setSelectedSubject(e.target.value);
                                            setEditingQuestion(null);
                                        }}
                                        style={{ maxWidth: '280px' }}
                                    >
                                        {renderSubjectOptions()}
                                    </select>

                                    <select
                                        value={selectedGrade}
                                        onChange={(e) => {
                                            setSelectedGrade(parseInt(e.target.value, 10));
                                            setEditingQuestion(null);
                                        }}
                                        style={{ maxWidth: '150px' }}
                                    >
                                        {GRADES.map(g => (
                                            <option key={g} value={g}>Kelas {g}</option>
                                        ))}
                                    </select>

                                    <button
                                        type="button"
                                        onClick={handleDownloadSoalTemplate}
                                        className="admin-btn btn-secondary"
                                    >
                                        Unduh Template Excel
                                    </button>

                                    <label htmlFor="admin-upload-soal-excel" className="admin-btn btn-info">
                                        Import Soal Excel
                                    </label>
                                    <input
                                        id="admin-upload-soal-excel"
                                        type="file"
                                        accept=".xlsx, .xls, .csv"
                                        onChange={handleUploadSoalExcel}
                                        style={{ display: 'none' }}
                                    />
                                </div>

                                {filteredQuestions.length > 0 && (
                                    <button
                                        type="button"
                                        className="delete-btn"
                                        onClick={handleDeleteAllFilteredQuestions}
                                    >
                                        Hapus Semua Soal Ini ({filteredQuestions.length})
                                    </button>
                                )}
                            </div>

                            {editingQuestion ? (
                                <div className="admin-card-box">
                                    <h4>Edit Soal #{editingQuestion.id}</h4>
                                    <form onSubmit={handleSaveEdit}>
                                        <div className="form-field">
                                            <label>Teks Pertanyaan</label>
                                            <textarea
                                                rows="3"
                                                placeholder="Tulis teks pertanyaan (mendukung huruf Latin & Arab)..."
                                                dir={isArabicText(editingQuestion.text) ? 'rtl' : 'ltr'}
                                                value={editingQuestion.text}
                                                onChange={(e) =>
                                                    setEditingQuestion({ ...editingQuestion, text: e.target.value })
                                                }
                                                required
                                            />
                                        </div>

                                        <div className="form-field" style={{ marginTop: '10px' }}>
                                            <label>URL Gambar Soal (Opsional)</label>
                                            <input
                                                type="url"
                                                placeholder="https://.../gambar.jpg"
                                                value={editingQuestion.imageUrl || ''}
                                                onChange={(e) =>
                                                    setEditingQuestion({ ...editingQuestion, imageUrl: e.target.value })
                                                }
                                            />
                                        </div>

                                        <div className="form-grid-4" style={{ marginTop: '12px' }}>
                                            {LABELS.map((label, idx) => (
                                                <div className="form-field" key={label}>
                                                    <label>Pilihan {label}</label>
                                                    <input
                                                        type="text"
                                                        placeholder={`Pilihan ${label}`}
                                                        dir={isArabicText(editingQuestion.options[idx]) ? 'rtl' : 'ltr'}
                                                        value={editingQuestion.options[idx] || ''}
                                                        onChange={(e) => {
                                                            const updatedOpts = [...editingQuestion.options];
                                                            updatedOpts[idx] = e.target.value;
                                                            setEditingQuestion({
                                                                ...editingQuestion,
                                                                options: updatedOpts,
                                                            });
                                                        }}
                                                        required
                                                    />
                                                </div>
                                            ))}
                                        </div>

                                        <div className="form-grid-3" style={{ marginTop: '12px' }}>
                                            <div className="form-field">
                                                <label>Kunci Jawaban</label>
                                                <select
                                                    value={editingQuestion.key}
                                                    onChange={(e) =>
                                                        setEditingQuestion({ ...editingQuestion, key: e.target.value })
                                                    }
                                                >
                                                    {LABELS.map(lbl => (
                                                        <option key={lbl} value={lbl}>Kunci Jawaban: {lbl}</option>
                                                    ))}
                                                </select>
                                            </div>

                                            <div className="form-field">
                                                <label>Bobot Poin</label>
                                                <input
                                                    type="number"
                                                    min="1"
                                                    max="100"
                                                    value={editingQuestion.weight}
                                                    onChange={(e) =>
                                                        setEditingQuestion({ ...editingQuestion, weight: e.target.value })
                                                    }
                                                    required
                                                />
                                            </div>
                                        </div>

                                        <div className="form-actions-row">
                                            <button type="submit" className="admin-btn btn-primary">
                                                Simpan Perubahan
                                            </button>
                                            <button
                                                type="button"
                                                className="admin-btn btn-secondary"
                                                onClick={() => setEditingQuestion(null)}
                                            >
                                                Batal
                                            </button>
                                        </div>
                                    </form>
                                </div>
                            ) : (
                                <div className="admin-card-box">
                                    <h4>Tambah Soal Baru ({selectedSubject} - Kelas {selectedGrade})</h4>
                                    <form onSubmit={handleAddQuestionSubmit}>
                                        <div className="form-field">
                                            <label>Teks Pertanyaan</label>
                                            <textarea
                                                rows="3"
                                                placeholder="Tulis pertanyaan di sini (mendukung teks Arab & Latin)..."
                                                dir={isArabicText(newQuestion.text) ? 'rtl' : 'ltr'}
                                                value={newQuestion.text}
                                                onChange={(e) =>
                                                    setNewQuestion({ ...newQuestion, text: e.target.value })
                                                }
                                                required
                                            />
                                        </div>

                                        <div className="form-field" style={{ marginTop: '10px' }}>
                                            <label>URL Gambar Soal (Opsional)</label>
                                            <input
                                                type="url"
                                                placeholder="https://.../gambar.jpg"
                                                value={newQuestion.imageUrl}
                                                onChange={(e) =>
                                                    setNewQuestion({ ...newQuestion, imageUrl: e.target.value })
                                                }
                                            />
                                        </div>

                                        <div className="form-grid-4" style={{ marginTop: '12px' }}>
                                            {LABELS.map((label, idx) => (
                                                <div className="form-field" key={label}>
                                                    <label>Pilihan {label}</label>
                                                    <input
                                                        type="text"
                                                        placeholder={`Pilihan ${label}`}
                                                        dir={isArabicText(newQuestion.options[idx]) ? 'rtl' : 'ltr'}
                                                        value={newQuestion.options[idx]}
                                                        onChange={(e) => {
                                                            const updatedOpts = [...newQuestion.options];
                                                            updatedOpts[idx] = e.target.value;
                                                            setNewQuestion({ ...newQuestion, options: updatedOpts });
                                                        }}
                                                        required
                                                    />
                                                </div>
                                            ))}
                                        </div>

                                        <div className="form-grid-3" style={{ marginTop: '12px' }}>
                                            <div className="form-field">
                                                <label>Kunci Jawaban</label>
                                                <select
                                                    value={newQuestion.key}
                                                    onChange={(e) =>
                                                        setNewQuestion({ ...newQuestion, key: e.target.value })
                                                    }
                                                >
                                                    {LABELS.map(lbl => (
                                                        <option key={lbl} value={lbl}>Kunci Jawaban: {lbl}</option>
                                                    ))}
                                                </select>
                                            </div>

                                            <div className="form-field">
                                                <label>Bobot Poin</label>
                                                <input
                                                    type="number"
                                                    min="1"
                                                    max="100"
                                                    value={newQuestion.weight}
                                                    onChange={(e) =>
                                                        setNewQuestion({ ...newQuestion, weight: e.target.value })
                                                    }
                                                    required
                                                />
                                            </div>
                                        </div>

                                        <div className="form-actions-row">
                                            <button type="submit" className="admin-btn btn-primary">
                                                + Simpan ke Bank Soal
                                            </button>
                                        </div>
                                    </form>
                                </div>
                            )}

                            <div className="table-responsive" style={{ marginTop: '20px' }}>
                                <table className="admin-data-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: '55px' }}>No.</th>
                                            <th>Pertanyaan</th>
                                            <th>Pilihan Jawaban</th>
                                            <th style={{ width: '75px' }}>Kunci</th>
                                            <th style={{ width: '75px' }}>Bobot</th>
                                            <th style={{ width: '150px' }}>Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredQuestions.map((soal, idx) => {
                                            const opts = normalizeOptions(soal.options);
                                            const arabicQuestion = isArabicText(soal.text);

                                            return (
                                                <tr key={soal.id}>
                                                    <td>{idx + 1}</td>
                                                    <td
                                                        dir={arabicQuestion ? 'rtl' : 'ltr'}
                                                        style={{
                                                            fontSize: arabicQuestion ? '1.2rem' : 'inherit',
                                                            lineHeight: arabicQuestion ? '1.8' : 'inherit',
                                                        }}
                                                    >
                                                        <div>{soal.text}</div>
                                                        {soal.imageUrl && (
                                                            <img
                                                                src={soal.imageUrl}
                                                                alt="Lampiran Soal"
                                                                style={{
                                                                    maxHeight: '100px',
                                                                    marginTop: '8px',
                                                                    borderRadius: '6px',
                                                                }}
                                                            />
                                                        )}
                                                    </td>
                                                    <td>
                                                        <ul style={{ margin: 0, paddingLeft: '18px' }}>
                                                            {opts.map((opt, optIdx) => {
                                                                const lbl = LABELS[optIdx];
                                                                const isKey = soal.key === lbl;
                                                                return (
                                                                    <li
                                                                        key={lbl}
                                                                        dir={isArabicText(opt) ? 'rtl' : 'ltr'}
                                                                        style={{
                                                                            fontWeight: isKey ? 700 : 400,
                                                                            color: isKey ? '#16a34a' : 'inherit',
                                                                        }}
                                                                    >
                                                                        <strong>{lbl}.</strong> {opt}
                                                                    </li>
                                                                );
                                                            })}
                                                        </ul>
                                                    </td>
                                                    <td><strong>{soal.key}</strong></td>
                                                    <td>{soal.weight}</td>
                                                    <td>
                                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                                            <button
                                                                type="button"
                                                                className="admin-btn btn-secondary"
                                                                style={{ padding: '6px 9px', fontSize: '0.78rem' }}
                                                                onClick={() => handleStartEdit(soal)}
                                                            >
                                                                Edit
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="delete-btn"
                                                                onClick={() => handleDeleteSingleQuestion(soal.id)}
                                                            >
                                                                Hapus
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            {filteredQuestions.length === 0 && (
                                <p className="empty-state-msg">
                                    Belum ada soal untuk {selectedSubject} Kelas {selectedGrade}.
                                </p>
                            )}
                        </div>
                    )}

                    {/* === TAB 7: RIWAYAT NILAI PER MATA PELAJARAN & PER KELAS === */}
                    {activeTab === 'results' && (
                        <div>
                            <div className="admin-filter-bar" style={{ alignItems: 'center' }}>
                                <select
                                    value={resultFilterSubject}
                                    onChange={(e) => setResultFilterSubject(e.target.value)}
                                    style={{ maxWidth: '260px' }}
                                >
                                    <option value="all">Semua Mata Pelajaran</option>
                                    {renderSubjectOptions()}
                                </select>

                                <select
                                    value={resultFilterGrade}
                                    onChange={(e) => setResultFilterGrade(e.target.value)}
                                    style={{ maxWidth: '165px' }}
                                >
                                    <option value="all">Semua Kelas</option>
                                    {GRADES.map(g => (
                                        <option key={g} value={g}>
                                            Kelas {g}
                                        </option>
                                    ))}
                                </select>

                                <input
                                    type="text"
                                    placeholder="Cari nama siswa, ujian, atau mapel..."
                                    value={resultSearchQuery}
                                    onChange={(e) => setResultSearchQuery(e.target.value)}
                                />

                                <button
                                    type="button"
                                    onClick={handleExportResultsExcel}
                                    className="admin-btn btn-success"
                                >
                                    Export Rekap Nilai (.xls)
                                </button>
                            </div>

                            <div className="table-responsive">
                                <table className="admin-data-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: '55px' }}>No.</th>
                                            <th>Nama Siswa</th>
                                            <th style={{ width: '105px' }}>Kelas</th>
                                            <th>Asesmen &amp; Mapel</th>
                                            <th style={{ width: '90px' }}>Nilai</th>
                                            <th style={{ width: '130px' }}>Status KKM</th>
                                            <th style={{ width: '125px' }}>Pelanggaran</th>
                                            {(typeof onViewDetail === 'function' || typeof onResetStudentExam === 'function') && (
                                                <th style={{ width: '190px' }}>Aksi</th>
                                            )}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredResults.map((result, idx) => {
                                            const matchedExam = examsList.find(e => e.id === result.examId);
                                            const kkm = matchedExam?.kkm || 75;
                                            const isPassed = Number(result.score) >= kkm;
                                            const rowKey = `${result.examId}-${result.studentUsername || result.studentName}-${idx}`;
                                            const isResetting = resettingRowKey === rowKey;

                                            return (
                                                <tr key={rowKey}>
                                                    <td>{idx + 1}</td>
                                                    <td>
                                                        <strong>{result.studentName}</strong>
                                                        {result.date && (
                                                            <div style={{ fontSize: '0.78rem', opacity: 0.78 }}>
                                                                {result.date}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td>
                                                        <span className="grade-badge">Kelas {result.grade}</span>
                                                    </td>
                                                    <td>
                                                        <div><strong>{result.name}</strong></div>
                                                        <small style={{ opacity: 0.82 }}>{result.subject}</small>
                                                    </td>
                                                    <td>
                                                        <strong
                                                            style={{
                                                                fontSize: '1.05rem',
                                                                color: isPassed ? '#16a34a' : '#dc2626',
                                                            }}
                                                        >
                                                            {result.score}
                                                        </strong>
                                                    </td>
                                                    <td>
                                                        <span
                                                            style={{
                                                                padding: '4px 10px',
                                                                borderRadius: '999px',
                                                                fontSize: '0.78rem',
                                                                fontWeight: 700,
                                                                background: isPassed
                                                                    ? 'rgba(22, 163, 74, 0.15)'
                                                                    : 'rgba(220, 38, 38, 0.15)',
                                                                color: isPassed ? '#16a34a' : '#dc2626',
                                                            }}
                                                        >
                                                            {isPassed ? `Tuntas (≥${kkm})` : `Remidi (<${kkm})`}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <strong
                                                            style={{
                                                                color: (result.violationCount || 0) > 0 ? '#dc2626' : '#16a34a',
                                                            }}
                                                        >
                                                            {result.violationCount || 0}x
                                                        </strong>
                                                    </td>
                                                    {(typeof onViewDetail === 'function' || typeof onResetStudentExam === 'function') && (
                                                        <td>
                                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                                                {typeof onViewDetail === 'function' && (
                                                                    <button
                                                                        type="button"
                                                                        className="admin-btn btn-info"
                                                                        style={{ padding: '6px 9px', fontSize: '0.78rem' }}
                                                                        onClick={() => onViewDetail(result)}
                                                                    >
                                                                        Detail
                                                                    </button>
                                                                )}
                                                                {typeof onResetStudentExam === 'function' && (
                                                                    <button
                                                                        type="button"
                                                                        className="delete-btn"
                                                                        disabled={isResetting}
                                                                        onClick={() => handleResetStudentExamClick(result, rowKey)}
                                                                    >
                                                                        {isResetting ? 'Mereset...' : 'Reset'}
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </td>
                                                    )}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            {filteredResults.length === 0 && (
                                <p className="empty-state-msg">Belum ada riwayat nilai siswa yang sesuai dengan filter.</p>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export default AdminDashboard;
