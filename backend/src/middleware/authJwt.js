import jwt from "jsonwebtoken";
import { JWT_SECRET } from "./secret.js";

/** Verify a JWT and return { sub, username } — shared by REST + socket auth */
export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}
