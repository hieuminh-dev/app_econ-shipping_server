export const serializeUser = (user) => {
    const { password, ...safeUser } = user;
    return safeUser;
};
