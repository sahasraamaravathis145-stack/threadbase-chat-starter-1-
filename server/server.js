
import "dotenv/config";
import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import { createServer } from "http";
import { Server } from "socket.io";
import { verifyToken } from "./middleware/auth.js";

const app = express();
app.use(cors({ origin: "http://localhost:5173", credentials: true }));
app.use(express.json());

// Demo users - log in as either to test chat in two windows.
const USERS = [
  { userId: 1, name: "Ada", email: "ada@threadbase.dev", password: "password" },
  { userId: 2, name: "Linus", email: "linus@threadbase.dev", password: "password" },
];

// POST /auth/login -> { accessToken, user }
app.post("/auth/login", (req, res) => {
  const { email, password } = req.body ?? {};
  const found = USERS.find((u) => u.email === email && u.password === password);
  if (!found) return res.status(401).json({ error: "Invalid credentials" });

  const accessToken = jwt.sign(
    { userId: found.userId, name: found.name },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );
  res.json({ accessToken, user: { userId: found.userId, name: found.name } });
});

// A normal protected route (unchanged, uses the HTTP verifyToken).
app.get("/api/me", verifyToken, (req, res) => res.json({ user: req.user }));

/* =====================================================================
  YOUR WORK (Tasks 1-2):
  1. npm install socket.io
  2. Wrap this Express app with an HTTP server and attach Socket.io:
       import { createServer } from "http";
       import { Server } from "socket.io";
       const httpServer = createServer(app);
       const io = new Server(httpServer, {
         cors: { origin: "http://localhost:5173", credentials: true },
       });
  3. (Task: auth) io.use((socket, next) => { ... }) verify the JWT from
     socket.handshake.auth.token, store the payload on socket.data.user.
  4. (Task: rooms) io.on("connection", (socket) => {
       socket.on("room:join", (roomId) => socket.join(roomId));
       socket.on("chat:message", ({ roomId, text }) => {
         io.to(roomId).emit("chat:message", { ...message... });
       });
     });
  5. Replace app.listen below with httpServer.listen so Socket.io actually starts.
  ===================================================================== */

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: "http://localhost:5173",
    credentials: true,
  },
});

// Authenticate every socket connection using JWT.
io.use((socket, next) => {
  const token = socket.handshake.auth.token;

  if (!token) {
    return next(new Error("No token provided"));
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    socket.data.user = payload;
    next();
  } catch {
    next(new Error("Invalid token"));
  }
});

// Handle room joining and live chat messages.
io.on("connection", (socket) => {
  console.log(`Socket connected: ${socket.data.user.name}`);

  socket.on("room:join", (roomId) => {
    socket.join(roomId);
    console.log(`${socket.data.user.name} joined room ${roomId}`);
  });

  socket.on("chat:message", ({ roomId, text }) => {
    if (typeof roomId !== "string" || !roomId.trim()) return;
    if (typeof text !== "string" || !text.trim()) return;

    const message = {
      id: crypto.randomUUID(),
      text: text.trim(),
      user: socket.data.user.name,
      timestamp: Date.now(),
    };

    // Broadcast to everyone in the room, including the sender.
    io.to(roomId).emit("chat:message", message);
  });

  socket.on("disconnect", () => {
    console.log(`${socket.data.user.name} disconnected`);
  });
});

const PORT = process.env.PORT ?? 3001;

httpServer.listen(PORT, () => {
  console.log(`Server on http://localhost:${PORT}`);
  console.log("  POST /auth/login");
  console.log("  Socket.io: ready");
});
