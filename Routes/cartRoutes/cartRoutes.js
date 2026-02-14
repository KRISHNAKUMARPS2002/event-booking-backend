// routes/cartRoutes.js
import express from "express";
import {
  addToCart,
  getUserCart,
  removeFromCart,
} from "../../controller/cartController.js";

const router = express.Router();

router.post("/add", addToCart);
router.get("/:email", getUserCart);
router.delete("/remove", removeFromCart);

export default router;
