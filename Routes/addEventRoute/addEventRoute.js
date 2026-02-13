// Routes/addEventRoute/addEventRoute.js
import express from "express";
import upload from "../../Middleware/upload.js";
import {
  createEvent,
  getSingleEvent,
  getAllEvents,
  getPopularEvents,
  deleteEvent,
  updateEvent,
} from "../../controller/addEventController.js";

const router = express.Router();

router.post(
  "/add-event",
  upload.fields([
    { name: "mediaFiles", maxCount: 10 },
    { name: "ticketPdf", maxCount: 1 },
  ]),
  createEvent,
);

// DELETE
router.delete("/delete/:id", deleteEvent);

// UPDATE (PUT)
router.put(
  "/update-event/:id",
  upload.fields([
    { name: "mediaFiles", maxCount: 10 },
    { name: "ticketPdf", maxCount: 1 },
  ]),
  updateEvent,
);

router.get("/all-events", getAllEvents);
router.get("/popular", getPopularEvents);
router.get("/:id", getSingleEvent);

export default router;
