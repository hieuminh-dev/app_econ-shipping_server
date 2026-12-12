import { createHmac, timingSafeEqual } from 'node:crypto';
import { getOrderStatusCategory } from '../utils/orderStatus.js';

export const DELIVERY_PROOF_GEOFENCE_METERS = 500;

export const createDeliveryOtp = (orderId, createdAt, secret = process.env.DELIVERY_OTP_SECRET || process.env.JWT_SECRET) => {
    if (typeof secret !== 'string' || !secret.trim()) {
        throw Object.assign(new Error('Mã xác nhận giao hàng chưa được cấu hình'), {
            code: 'DELIVERY_OTP_NOT_CONFIGURED'
        });
    }

    const digest = createHmac('sha256', secret.trim())
        .update(`${String(orderId)}:${String(createdAt ?? '')}`)
        .digest();
    return String(digest.readUInt32BE(0) % 1_000_000).padStart(6, '0');
};

export const getCustomerDeliveryOtp = (orderId, orderData, secret) => {
    if (orderData?.shipperId === null || orderData?.shipperId === undefined ||
        ['completed', 'cancelled'].includes(getOrderStatusCategory(orderData?.status))) {
        return null;
    }

    return createDeliveryOtp(orderId, orderData.createdAt, secret);
};

export const matchesDeliveryOtp = (providedOtp, expectedOtp) => {
    if (typeof providedOtp !== 'string' || !/^\d{6}$/.test(providedOtp) ||
        typeof expectedOtp !== 'string' || !/^\d{6}$/.test(expectedOtp)) {
        return false;
    }

    return timingSafeEqual(Buffer.from(providedOtp), Buffer.from(expectedOtp));
};

export const recordDeliveryOtpFailure = (currentState, now = Date.now()) => {
    const state = currentState || {};
    if (Number(state.lockedUntil) > now) return state;

    const windowIsCurrent = Number(state.windowStartedAt) > 0 &&
        now - Number(state.windowStartedAt) < 10 * 60 * 1000;
    const windowStartedAt = windowIsCurrent ? Number(state.windowStartedAt) : now;
    const attempts = (windowIsCurrent ? Number(state.attempts) || 0 : 0) + 1;
    return {
        attempts,
        windowStartedAt,
        lockedUntil: attempts >= 5 ? now + 10 * 60 * 1000 : 0
    };
};
