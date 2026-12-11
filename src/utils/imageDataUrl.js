const MAX_IMAGE_BYTES = 7 * 1024 * 1024;
const IMAGE_DATA_URL_PATTERN = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i;

export const parseImageDataUrl = (dataUrl, maxBytes = MAX_IMAGE_BYTES) => {
    if (typeof dataUrl !== 'string') {
        throw new Error('Each photo must be a base64-encoded image.');
    }

    const match = dataUrl.match(IMAGE_DATA_URL_PATTERN);
    if (!match) {
        throw new Error('Photos must be JPEG, PNG, or WebP data URLs.');
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > maxBytes) {
        throw new Error(`Each photo must be smaller than ${Math.floor(maxBytes / (1024 * 1024))} MB.`);
    }

    return {
        buffer,
        mimeType: match[1].toLowerCase()
    };
};

export const parseImageDataUrls = (dataUrls, maxBytes = MAX_IMAGE_BYTES) => {
    if (!Array.isArray(dataUrls)) {
        throw new Error('Photos must be provided as an array.');
    }

    return dataUrls.map((dataUrl) => parseImageDataUrl(dataUrl, maxBytes));
};
