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
  deleteSinglePdfTicket,
} from "../../controller/addEventController.js";

const router = express.Router();

router.post("/add-event", upload.any(), createEvent);

// DELETE
router.delete("/delete/:id", deleteEvent);

// Delete a specific PDF ticket page
router.delete(
  "/delete-ticket/:eventId/:categoryId/:ticketId",
  deleteSinglePdfTicket,
);

// UPDATE
router.put("/update-event/:id", upload.any(), updateEvent);

router.get("/all-events", getAllEvents);
router.get("/popular", getPopularEvents);
router.get("/:id", getSingleEvent);

export default router;
