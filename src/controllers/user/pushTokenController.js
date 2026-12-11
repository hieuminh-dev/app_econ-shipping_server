import {
    registerExpoPushToken,
    unregisterExpoPushToken
} from '../../services/pushNotificationService.js';

const registerPushToken = async (req, res) => {
    const { token, platform } = req.body || {};
    if (typeof token !== 'string' || typeof platform !== 'string') {
        return res.status(400).json({ error: 'token and platform are required' });
    }

    try {
        await registerExpoPushToken(req.user.email, token, platform);
        return res.status(200).json({ registered: true });
    } catch (error) {
        if (error.code === 'INVALID_EXPO_PUSH_TOKEN' ||
            error.code === 'INVALID_NOTIFICATION_PLATFORM') {
            return res.status(400).json({ error: error.message });
        }

        console.error('Error registering push token:', {
            code: error.code || 'PUSH_TOKEN_REGISTRATION_FAILED',
            errorName: error instanceof Error ? error.name : 'UnknownError'
        });
        return res.status(500).json({ error: 'Không thể đăng ký thông báo trên thiết bị' });
    }
};

const deletePushToken = async (req, res) => {
    const { token } = req.body || {};
    if (typeof token !== 'string') {
        return res.status(400).json({ error: 'token is required' });
    }

    try {
        await unregisterExpoPushToken(req.user.email, token);
        return res.status(200).json({ removed: true });
    } catch (error) {
        if (error.code === 'INVALID_EXPO_PUSH_TOKEN') {
            return res.status(400).json({ error: error.message });
        }

        console.error('Error removing push token:', {
            code: error.code || 'PUSH_TOKEN_REMOVAL_FAILED',
            errorName: error instanceof Error ? error.name : 'UnknownError'
        });
        return res.status(500).json({ error: 'Không thể hủy đăng ký thông báo trên thiết bị' });
    }
};

export { registerPushToken, deletePushToken };
