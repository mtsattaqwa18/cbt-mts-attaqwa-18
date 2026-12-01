// src/utils/tokenUtils.js

export const generateExamToken = (length = 6) => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let token = '';
    for (let i = 0; i < length; i++) {
        token += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return token.toUpperCase();
};

export const normalizeToken = (rawToken) => {
    if (rawToken === null || rawToken === undefined) return '';
    return String(rawToken).trim().toUpperCase().replace(/\s+/g, '');
};

export const isTokenValidForExam = (exam, inputToken) => {
    if (!exam || !exam.requireToken) return true;
    const expected = normalizeToken(exam.examToken || exam.token || '');
    if (!expected) return false;
    return normalizeToken(inputToken) === expected;
};
