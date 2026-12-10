export const validateUserProfile = (input) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return { error: 'Thông tin hồ sơ không hợp lệ' };
    }

    const { userName, phone = '', address = '' } = input;
    if (typeof userName !== 'string' || userName.trim().length < 2 || userName.trim().length > 60) {
        return { error: 'Tên hiển thị phải có từ 2 đến 60 ký tự' };
    }
    if (typeof phone !== 'string' || (phone.trim() && !/^\+?[0-9\s()-]{7,20}$/.test(phone.trim()))) {
        return { error: 'Số điện thoại không hợp lệ' };
    }
    if (typeof address !== 'string' || address.trim().length > 250) {
        return { error: 'Địa chỉ không được vượt quá 250 ký tự' };
    }

    return {
        value: {
            userName: userName.trim(),
            phone: phone.trim(),
            address: address.trim()
        }
    };
};
