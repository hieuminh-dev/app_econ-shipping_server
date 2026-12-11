import { createHash } from 'node:crypto';
import { db } from '../config/firebase.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_TOKEN_PATTERN = /^(?:Expo|Exponent)PushToken\[[A-Za-z0-9._-]+\]$/;
const encodeEmail = (email) => email.replace(/\./g, '_dot_').replace(/@/g, '_at_');
const getTokenKey = (token) => createHash('sha256').update(token).digest('hex');

export const isValidExpoPushToken = (token) =>
    typeof token === 'string' && EXPO_TOKEN_PATTERN.test(token);

export const registerExpoPushToken = async (email, token, platform) => {
    if (!isValidExpoPushToken(token)) {
        const error = new Error('Invalid Expo push token');
        error.code = 'INVALID_EXPO_PUSH_TOKEN';
        throw error;
    }
    if (!['ios', 'android'].includes(platform)) {
        const error = new Error('Unsupported notification platform');
        error.code = 'INVALID_NOTIFICATION_PLATFORM';
        throw error;
    }

    await db.ref(`users/${encodeEmail(email)}/expoPushTokens/${getTokenKey(token)}`).set({
        token,
        platform,
        updatedAt: Date.now()
    });
};

export const unregisterExpoPushToken = async (email, token) => {
    if (!isValidExpoPushToken(token)) {
        const error = new Error('Invalid Expo push token');
        error.code = 'INVALID_EXPO_PUSH_TOKEN';
        throw error;
    }

    await db.ref(`users/${encodeEmail(email)}/expoPushTokens/${getTokenKey(token)}`).remove();
};

const getUserTokenRecords = async (email) => {
    if (typeof email !== 'string' || !email) return [];
    const snapshot = await db.ref(`users/${encodeEmail(email)}/expoPushTokens`).once('value');
    const records = snapshot.val();
    if (!records || typeof records !== 'object') return [];

    return Object.entries(records)
        .filter(([, record]) => isValidExpoPushToken(record?.token))
        .map(([key, record]) => ({ email, key, token: record.token }));
};

export const sendExpoPushNotifications = async (emails, notification) => {
    const uniqueEmails = [...new Set(emails.filter((email) => typeof email === 'string' && email))];
    const tokenRecords = (await Promise.all(uniqueEmails.map(getUserTokenRecords))).flat();
    if (tokenRecords.length === 0) return { sent: 0 };

    for (let offset = 0; offset < tokenRecords.length; offset += 100) {
        const batch = tokenRecords.slice(offset, offset + 100);
        const response = await fetch(EXPO_PUSH_URL, {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(batch.map(({ token }) => ({
                to: token,
                sound: 'default',
                title: notification.title,
                body: notification.body,
                data: notification.data || {},
                priority: 'high'
            }))),
            signal: AbortSignal.timeout(15000)
        });

        if (!response.ok) {
            const error = new Error(`Expo push service returned HTTP ${response.status}`);
            error.code = 'EXPO_PUSH_FAILED';
            error.httpStatus = response.status;
            throw error;
        }

        const result = await response.json();
        const tickets = Array.isArray(result?.data) ? result.data : [];
        const invalidTokenRemovals = [];
        tickets.forEach((ticket, index) => {
            if (
                ticket?.status === 'error' &&
                ticket?.details?.error === 'DeviceNotRegistered' &&
                batch[index]
            ) {
                const { email, key } = batch[index];
                invalidTokenRemovals.push(
                    db.ref(`users/${encodeEmail(email)}/expoPushTokens/${key}`).remove()
                );
            }
        });
        await Promise.all(invalidTokenRemovals);
    }

    return { sent: tokenRecords.length };
};
