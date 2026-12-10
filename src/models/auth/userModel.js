import { db } from "../../config/firebase.js"
import { serializeUser } from "../../utils/userSerialization.js"

const encodeEmail = (email) => {
    return email.replace(/\./g, '_dot_').replace(/@/g, '_at_');
};

const getNextUserId = async () => {
    const counterRef = db.ref('counters/userId');
    const snapshot = await counterRef.once('value');
    const currentId = snapshot.val() || 0;
    const nextId = currentId + 1;
    await counterRef.set(nextId);
    return nextId;
};

const createUser = async (userName, firebaseUid, email, password, role = 'customer') => {
    try {
        const idUser = await getNextUserId();
        const encodedEmail = encodeEmail(email);
        const userRef = db.ref(`users/${encodedEmail}`);

        const userData = {
            idUser: idUser,
            firebaseUid: firebaseUid,
            userName: userName,
            email: email,
            password: password,
            role: role, // Mặc định là customer
            status: 'active',
            createdAt: new Date().toISOString()
        };

        await userRef.set(userData);
        console.log("Create account successful");
        return userData;
    } catch (error) {
        console.error("Error:", error);
        throw error;
    }
};

const loginUser = {
    async findByUsernameAndPassword(username, password) {
        try {
            const usersRef = db.ref('users');
            const snapshot = await usersRef.once('value');
            const users = snapshot.val();
            
            if (!users) {
                throw new Error('Invalid username or password');
            }

            for (const key in users) {
                const user = users[key];
                if (user.userName === username && user.password === password) {
                    return user;
                }
            }
            
            throw new Error('Invalid username or password');
        } catch (error) {
            console.error("Error:", error);
            throw error;
        }
    }
};

const updateUserRole = async (email, newRole) => {
    try {
        const encodedEmail = encodeEmail(email);
        const userRef = db.ref(`users/${encodedEmail}`);
        const snapshot = await userRef.once('value');
        const userData = snapshot.val();

        if (!userData) {
            throw new Error('User not found');
        }

        await userRef.update({ role: newRole });
        return serializeUser({ ...userData, role: newRole });
    } catch (error) {
        console.error("Error:", error);
        throw error;
    }
};

const getUserProfile = async (email) => {
    const encodedEmail = encodeEmail(email);
    const snapshot = await db.ref(`users/${encodedEmail}`).once('value');
    const userData = snapshot.val();

    if (!userData) {
        return null;
    }

    const { userName, email: userEmail, phone = '', address = '', role, status } = userData;
    return { userName, email: userEmail, phone, address, role, status };
};

const updateUserProfile = async (email, profile) => {
    const encodedEmail = encodeEmail(email);
    const userRef = db.ref(`users/${encodedEmail}`);
    const snapshot = await userRef.once('value');
    const userData = snapshot.val();

    if (!userData) {
        return null;
    }

    await userRef.update(profile);
    return {
        userName: profile.userName,
        email: userData.email,
        phone: profile.phone,
        address: profile.address,
        role: userData.role,
        status: userData.status
    };
};

const getAllUsers = async () => {
    try {
        const usersRef = db.ref('users');
        const snapshot = await usersRef.once('value');
        const users = snapshot.val();
        
        if (!users) {
            return [];
        }

        return Object.values(users).map(serializeUser);
    } catch (error) {
        console.error("Error:", error);
        throw error;
    }
};

export default {
    createUser,
    loginUser,
    updateUserRole,
    getUserProfile,
    updateUserProfile,
    getAllUsers
};