import { v2 as cloudinary } from 'cloudinary';
import { getOrderPhotoUploadOptions } from '../utils/orderPhotoStorage.js';

const getFileExtension = (mimeType) => ({
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp'
})[mimeType];

export const uploadCloudinaryImage = async ({
    buffer,
    mimeType,
    credentials,
    orderId,
    photoIndex,
    fetchImpl = fetch
}) => {
    if (!credentials.cloud_name || !credentials.api_key || !credentials.api_secret) {
        const error = new Error('Cloudinary is not configured on the server.');
        error.code = 'CLOUDINARY_NOT_CONFIGURED';
        throw error;
    }

    cloudinary.config(credentials);

    const uploadOptions = getOrderPhotoUploadOptions(orderId, photoIndex);
    const signedParameters = {
        folder: uploadOptions.folder,
        public_id: uploadOptions.public_id,
        overwrite: uploadOptions.overwrite,
        timestamp: Math.floor(Date.now() / 1000)
    };
    const signature = cloudinary.utils.api_sign_request(
        signedParameters,
        credentials.api_secret
    );
    const formData = new FormData();
    formData.append(
        'file',
        new Blob([buffer], { type: mimeType }),
        `${uploadOptions.public_id}.${getFileExtension(mimeType)}`
    );
    formData.append('api_key', credentials.api_key);
    Object.entries(signedParameters).forEach(([key, value]) => {
        formData.append(key, String(value));
    });
    formData.append('signature', signature);

    const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(credentials.cloud_name)}/image/upload`;
    const response = await fetchImpl(url, {
        method: 'POST',
        body: formData,
        signal: AbortSignal.timeout(60000)
    });
    const responseText = await response.text();

    let responseData;
    try {
        responseData = responseText ? JSON.parse(responseText) : null;
    } catch {
        responseData = null;
    }

    if (!response.ok) {
        const providerError = responseData?.error;
        const error = new Error(
            providerError?.message ||
            responseText.slice(0, 300) ||
            `Cloudinary returned HTTP ${response.status}`
        );
        error.name = 'CloudinaryUploadError';
        error.code = providerError?.code;
        error.http_code = response.status;
        error.request_id = response.headers.get('x-request-id') ||
            response.headers.get('x-cld-request-id') ||
            null;
        throw error;
    }

    if (!responseData?.secure_url) {
        const error = new Error('Cloudinary response did not contain a secure image URL.');
        error.code = 'INVALID_CLOUDINARY_RESPONSE';
        throw error;
    }

    return responseData.secure_url;
};
