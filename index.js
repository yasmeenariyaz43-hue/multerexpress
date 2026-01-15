require('dotenv').config();
const express = require('express');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;
const DB_PATH = path.join(__dirname, 'db.json');

// --- 1. CLOUDINARY CONFIGURATION ---
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

// --- 2. MULTER CONFIGURATION (Memory Storage) ---
const storage = multer.memoryStorage();
const fileFilter = (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
        cb(null, true);
    } else {
        cb(new Error('File type is not an image'), false);
    }
};
const upload = multer({ 
    storage, 
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB Limit
    fileFilter 
});

// --- 3. CUSTOM MIDDLEWARE: Unique Email Check ---
const uniqueEmailMiddleware = (req, res, next) => {
    const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
    const emailExists = db.users.some(u => u.email === req.body.email);
    
    if (emailExists) {
        return res.status(409).json({ error: "Email already exists" });
    }
    next();
};

// --- 4. GLOBAL MIDDLEWARE ---
app.use(express.json());

// --- 5. ROUTES ---
const userRouter = express.Router();

/**
 * POST /users/signup
 * Fields: name, email, password, profile (file)
 */
userRouter.post('/signup', upload.single('profile'), uniqueEmailMiddleware, async (req, res) => {
    try {
        // Validation: Ensure file exists
        if (!req.file) {
            return res.status(400).json({ error: "No file uploaded" });
        }

        // Upload Buffer to Cloudinary
        const streamUpload = (req) => {
            return new Promise((resolve, reject) => {
                const stream = cloudinary.uploader.upload_stream(
                    { folder: "masai_assignments" },
                    (error, result) => {
                        if (result) resolve(result);
                        else reject(error);
                    }
                );
                stream.end(req.file.buffer);
            });
        };

        const cloudinaryResult = await streamUpload(req);

        // Update db.json
        const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
        const newUser = {
            id: Date.now().toString(),
            name: req.body.name,
            email: req.body.email,
            profilePic: cloudinaryResult.secure_url
        };

        db.users.push(newUser);
        fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));

        // Success Response
        res.status(201).json({
            message: "User registered successfully",
            user: newUser
        });

    } catch (error) {
        res.status(500).json({ error: error.message || "Internal Server Error" });
    }
});

// Attach Router
app.use('/users', userRouter);

// Error Handling Middleware for Multer/Other errors
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        return res.status(400).json({ error: `Multer Error: ${err.message}` });
    }
    res.status(400).json({ error: err.message });
});

// --- 6. START SERVER ---
app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
