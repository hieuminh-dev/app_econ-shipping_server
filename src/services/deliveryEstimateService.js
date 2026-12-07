export const isLocationFresh = (updatedAt, now = Date.now()) => {
    const timestamp = typeof updatedAt === 'number' ? updatedAt : Date.parse(updatedAt);
    return Number.isFinite(timestamp) &&
        timestamp <= now &&
        now - timestamp <= 15 * 60 * 1000;
};

export const buildRouteOptions = (routes, now = Date.now()) => {
    const options = routes
        .map((route, index) => {
            const sections = Array.isArray(route.sections) ? route.sections : [];
            const summary = route.sections?.reduce(
                (total, section) => ({
                    distanceMeters: total.distanceMeters + (section.summary?.length || 0),
                    durationSeconds: total.durationSeconds + (section.summary?.duration || 0)
                }),
                { distanceMeters: 0, durationSeconds: 0 }
            );
            const polylines = sections
                .map((section) => section.polyline)
                .filter((polyline) => typeof polyline === 'string' && polyline.length > 0);

            if (!summary?.distanceMeters || !summary.durationSeconds || polylines.length === 0) {
                return null;
            }

            return {
                id: index + 1,
                distanceMeters: summary.distanceMeters,
                durationSeconds: summary.durationSeconds,
                polylines,
                estimatedArrival: new Date(now + summary.durationSeconds * 1000).toISOString()
            };
        })
        .filter(Boolean)
        .sort((left, right) => left.durationSeconds - right.durationSeconds);

    return options.map((option, index) => ({
        ...option,
        recommended: index === 0
    }));
};

const parseCoordinate = (value) => {
    const coordinate = Number(value);
    return Number.isFinite(coordinate) ? coordinate : null;
};

export const getDeliveryEstimate = async ({ order, now = Date.now() }) => {
    const apiKey = process.env.HERE_API_KEY;
    if (!apiKey) {
        const error = new Error('HERE_API_KEY is not configured');
        error.code = 'ROUTING_NOT_CONFIGURED';
        throw error;
    }

    const latitude = parseCoordinate(order.shipperLocation?.latitude);
    const longitude = parseCoordinate(order.shipperLocation?.longitude);
    if (latitude === null || longitude === null ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
        const error = new Error('Shipper location is not available');
        error.code = 'SHIPPER_LOCATION_MISSING';
        throw error;
    }

    const geocodeUrl = new URL('https://geocode.search.hereapi.com/v1/geocode');
    geocodeUrl.searchParams.set('q', order.recipient.address);
    geocodeUrl.searchParams.set('limit', '1');
    geocodeUrl.searchParams.set('apiKey', apiKey);

    const geocodeResponse = await fetch(geocodeUrl, {
        signal: AbortSignal.timeout(15000)
    });
    if (!geocodeResponse.ok) {
        const error = new Error('HERE geocoding request failed');
        error.code = 'ROUTING_PROVIDER_ERROR';
        throw error;
    }

    const geocodeResult = await geocodeResponse.json();
    const destination = geocodeResult.items?.[0]?.position;
    if (!destination ||
        !Number.isFinite(destination.lat) ||
        !Number.isFinite(destination.lng)) {
        const error = new Error('Recipient address could not be located');
        error.code = 'DESTINATION_NOT_FOUND';
        throw error;
    }

    const routeUrl = new URL('https://router.hereapi.com/v8/routes');
    routeUrl.searchParams.set('transportMode', 'car');
    routeUrl.searchParams.set('origin', `${latitude},${longitude}`);
    routeUrl.searchParams.set('destination', `${destination.lat},${destination.lng}`);
    routeUrl.searchParams.set('routingMode', 'fast');
    routeUrl.searchParams.set('departureTime', 'now');
    routeUrl.searchParams.set('alternatives', '2');
    routeUrl.searchParams.set('return', 'polyline,summary');
    routeUrl.searchParams.set('apikey', apiKey);

    const routeResponse = await fetch(routeUrl, {
        signal: AbortSignal.timeout(15000)
    });
    if (!routeResponse.ok) {
        const error = new Error('HERE routing request failed');
        error.code = 'ROUTING_PROVIDER_ERROR';
        throw error;
    }

    const routeResult = await routeResponse.json();
    const options = buildRouteOptions(routeResult.routes || [], now);
    if (options.length === 0) {
        const error = new Error('No route options were returned');
        error.code = 'ROUTE_NOT_FOUND';
        throw error;
    }

    return {
        generatedAt: new Date(now).toISOString(),
        shipperLocationUpdatedAt: order.shipperLocation.updatedAt,
        routes: options
    };
};
