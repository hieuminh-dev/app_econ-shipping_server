const createMapError = (statusCode, code, message) =>
    Object.assign(new Error(message), { statusCode, code });

export const parseMapCoordinates = (latitudeValue, longitudeValue) => {
    const parseCoordinate = (value) => {
        if ((typeof value !== 'number' && typeof value !== 'string') ||
            (typeof value === 'string' && !value.trim())) {
            return null;
        }

        const coordinate = Number(value);
        return Number.isFinite(coordinate) ? coordinate : null;
    };

    const latitude = parseCoordinate(latitudeValue);
    const longitude = parseCoordinate(longitudeValue);
    if (latitude === null || longitude === null ||
        latitude < -90 || latitude > 90 ||
        longitude < -180 || longitude > 180) {
        throw createMapError(400, 'INVALID_COORDINATES', 'Tọa độ không hợp lệ');
    }

    return { latitude, longitude };
};

export const buildShipperRouteOptions = (routes) =>
    (Array.isArray(routes) ? routes : [])
        .map((route, index) => {
            const sections = Array.isArray(route?.sections) ? route.sections : [];
            const summary = sections.reduce(
                (total, section) => ({
                    distanceMeters: total.distanceMeters + Number(section.summary?.length || 0),
                    durationSeconds: total.durationSeconds + Number(section.summary?.duration || 0)
                }),
                { distanceMeters: 0, durationSeconds: 0 }
            );
            const polylines = sections
                .map((section) => section.polyline)
                .filter((polyline) => typeof polyline === 'string' && polyline.length > 0);

            if (!summary.distanceMeters || !summary.durationSeconds || polylines.length === 0) {
                return null;
            }

            return {
                id: index + 1,
                ...summary,
                polylines
            };
        })
        .filter(Boolean)
        .sort((left, right) => left.durationSeconds - right.durationSeconds)
        .map((route, index) => ({
            ...route,
            recommended: index === 0
        }));

const requestHere = async (endpoint, parameters) => {
    const apiKey = process.env.HERE_API_KEY?.trim();
    if (!apiKey) {
        throw createMapError(
            503,
            'MAP_PROVIDER_NOT_CONFIGURED',
            'Dịch vụ bản đồ chưa được cấu hình trên máy chủ'
        );
    }

    const url = new URL(endpoint);
    Object.entries(parameters).forEach(([key, value]) => {
        url.searchParams.set(key, String(value));
    });
    url.searchParams.set('apiKey', apiKey);

    let response;
    try {
        response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    } catch {
        throw createMapError(502, 'MAP_PROVIDER_UNAVAILABLE', 'Dịch vụ bản đồ hiện không phản hồi');
    }

    if (!response.ok) {
        throw createMapError(502, 'MAP_PROVIDER_ERROR', 'Không thể truy vấn dịch vụ bản đồ');
    }

    try {
        return await response.json();
    } catch {
        throw createMapError(502, 'MAP_PROVIDER_ERROR', 'Dữ liệu bản đồ trả về không hợp lệ');
    }
};

const normalizeGeocodeResult = (item) => {
    const latitude = Number(item?.position?.lat);
    const longitude = Number(item?.position?.lng);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 ||
        longitude < -180 || longitude > 180) {
        throw createMapError(404, 'LOCATION_NOT_FOUND', 'Không tìm thấy tọa độ phù hợp');
    }

    return {
        lat: latitude,
        long: longitude,
        address: item.address?.label || item.title || '',
        city: item.address?.city || '',
        country: item.address?.countryName || '',
        postalCode: item.address?.postalCode || ''
    };
};

export const geocodeShipperAddress = async (address) => {
    if (typeof address !== 'string' || !address.trim() || address.trim().length > 500) {
        throw createMapError(400, 'INVALID_ADDRESS', 'Vui lòng nhập địa chỉ hợp lệ');
    }

    const result = await requestHere('https://geocode.search.hereapi.com/v1/geocode', {
        q: address.trim(),
        limit: 1,
        lang: 'vi-VN'
    });
    const item = result.items?.[0];
    if (!item) {
        throw createMapError(404, 'LOCATION_NOT_FOUND', 'Không tìm thấy địa chỉ phù hợp');
    }

    return normalizeGeocodeResult(item);
};

export const reverseGeocodeShipperLocation = async (latitudeValue, longitudeValue) => {
    const { latitude, longitude } = parseMapCoordinates(latitudeValue, longitudeValue);
    const result = await requestHere('https://revgeocode.search.hereapi.com/v1/revgeocode', {
        at: `${latitude},${longitude}`,
        lang: 'vi-VN',
        limit: 1
    });
    const item = result.items?.[0];
    if (!item) {
        throw createMapError(404, 'LOCATION_NOT_FOUND', 'Không tìm thấy địa chỉ cho vị trí này');
    }

    return normalizeGeocodeResult(item);
};

export const getShipperDirections = async (
    originLatitude,
    originLongitude,
    destinationLatitude,
    destinationLongitude
) => {
    const origin = parseMapCoordinates(originLatitude, originLongitude);
    const destination = parseMapCoordinates(destinationLatitude, destinationLongitude);
    const result = await requestHere('https://router.hereapi.com/v8/routes', {
        transportMode: 'car',
        routingMode: 'fast',
        origin: `${origin.latitude},${origin.longitude}`,
        destination: `${destination.latitude},${destination.longitude}`,
        alternatives: 2,
        return: 'polyline,summary'
    });
    const routes = buildShipperRouteOptions(result.routes);
    if (routes.length === 0) {
        throw createMapError(404, 'ROUTE_NOT_FOUND', 'Không tìm thấy tuyến đường phù hợp');
    }

    return { routes };
};
