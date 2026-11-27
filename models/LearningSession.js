const mongoose = require("mongoose");
const {
  SESSION_MODULE_IDS,
  MAX_SESSION_SECONDS,
} = require("../utils/learningStats");

const learningSessionSchema = new mongoose.Schema(
  {
    child: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Child",
      required: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
    },
    startedAt: {
      type: Date,
      required: true,
    },
    endedAt: {
      type: Date,
      required: true,
      validate: {
        validator(value) {
          return !this.startedAt || value > this.startedAt;
        },
        message: "endedAt must be later than startedAt.",
      },
    },
    activeDurationSeconds: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_SESSION_SECONDS,
      validate: {
        validator: Number.isInteger,
        message: "activeDurationSeconds must be a whole number.",
      },
    },
    localDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    timezone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    moduleId: {
      type: String,
      enum: SESSION_MODULE_IDS,
      required: true,
    },
  },
  { timestamps: true }
);

learningSessionSchema.index(
  { child: 1, idempotencyKey: 1 },
  { unique: true, name: "child_idempotency_unique" }
);
learningSessionSchema.index(
  { child: 1, timezone: 1, localDate: 1 },
  { name: "child_timezone_local_date" }
);
learningSessionSchema.index(
  { child: 1, activeDurationSeconds: 1, localDate: 1 },
  { name: "child_qualifying_dates" }
);

module.exports = mongoose.model("LearningSession", learningSessionSchema);
