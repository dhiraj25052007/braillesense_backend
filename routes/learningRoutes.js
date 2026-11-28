const express = require("express");

const Child = require("../models/Child");
const LearningSession = require("../models/LearningSession");
const { protect } = require("../middleware/authMiddleware");
const { allowRoles } = require("../middleware/roleMiddleware");
const {
  ALLOWED_DAILY_GOALS,
  MIN_STREAK_QUALIFYING_SECONDS,
  MODULE_IDS,
  LearningSessionValidationError,
  validateLearningSessionInput,
  calculateStreaks,
  getLocalDate,
  getDashboardMetrics,
  hasCompletedAllPrologue,
  getModuleProgress,
} = require("../utils/learningStats");

function isSameSession(session, input) {
  return (
    new Date(session.startedAt).getTime() === input.startedAt.getTime() &&
    new Date(session.endedAt).getTime() === input.endedAt.getTime() &&
    session.activeDurationSeconds === input.activeDurationSeconds &&
    session.timezone === input.timezone &&
    session.moduleId === input.moduleId
  );
}

async function updateStreaks(child, SessionModel) {
  const qualifyingDates = await SessionModel.distinct("localDate", {
    child: child._id,
    activeDurationSeconds: { $gte: MIN_STREAK_QUALIFYING_SECONDS },
  });
  const streaks = calculateStreaks(qualifyingDates);

  if (streaks.lastActivityDate) {
    child.currentStreak = streaks.currentStreak;
    child.longestStreak = Math.max(
      Number(child.longestStreak) || 0,
      streaks.longestStreak
    );
    child.lastActivityDate = streaks.lastActivityDate;
    child.lastStreakUpdateDate = streaks.lastStreakUpdateDate;
    await child.save();
  }
  return streaks;
}

function createLearningRouter({
  ChildModel = Child,
  LearningSessionModel = LearningSession,
  authMiddleware = protect,
  parentRoleMiddleware = allowRoles("user"),
  nowProvider = () => new Date(),
} = {}) {
  const router = express.Router();

  router.post(
    "/me/sessions",
    authMiddleware,
    parentRoleMiddleware,
    async (req, res) => {
      try {
        const input = validateLearningSessionInput(req.body, nowProvider());
        const child = await ChildModel.findOne({ parent: req.user._id });

        if (!child) {
          return res.status(404).json({ message: "Child profile not found." });
        }
        if (
          ["alphabets", "numbers"].includes(input.moduleId) &&
          !child.prologueCompleted
        ) {
          return res.status(403).json({
            message: "Complete the Prologue before recording this module.",
          });
        }

        let session = await LearningSessionModel.findOne({
          child: child._id,
          idempotencyKey: input.idempotencyKey,
        });

        if (session) {
          if (!isSameSession(session, input)) {
            return res.status(409).json({
              message:
                "idempotencyKey has already been used for a different session.",
            });
          }
          await updateStreaks(child, LearningSessionModel);
          return res.status(200).json({
            message: "Learning session was already recorded.",
            duplicate: true,
            session,
          });
        }

        try {
          session = await LearningSessionModel.create({
            child: child._id,
            ...input,
          });
        } catch (error) {
          if (error.code !== 11000) {
            throw error;
          }

          session = await LearningSessionModel.findOne({
            child: child._id,
            idempotencyKey: input.idempotencyKey,
          });
          if (!session || !isSameSession(session, input)) {
            return res.status(409).json({
              message:
                "idempotencyKey has already been used for a different session.",
            });
          }
          await updateStreaks(child, LearningSessionModel);
          return res.status(200).json({
            message: "Learning session was already recorded.",
            duplicate: true,
            session,
          });
        }

        await updateStreaks(child, LearningSessionModel);
        return res.status(201).json({
          message: "Learning session recorded successfully.",
          duplicate: false,
          session,
        });
      } catch (error) {
        if (
          error instanceof LearningSessionValidationError ||
          error.name === "ValidationError"
        ) {
          return res.status(400).json({
            message: error.message || "Invalid learning session.",
          });
        }

        console.error("Create learning session error:", error.message);
        return res.status(500).json({
          message: "Could not record learning session.",
        });
      }
    }
  );

  router.post(
    "/me/progress/complete",
    authMiddleware,
    parentRoleMiddleware,
    async (req, res) => {
      try {
        const { itemIdentifier } = req.body || {};
        if (
          typeof itemIdentifier !== "string" ||
          !itemIdentifier.trim() ||
          itemIdentifier.trim().length > 160
        ) {
          return res.status(400).json({
            message:
              "itemIdentifier must be a non-empty string of at most 160 characters.",
          });
        }

        const child = await ChildModel.findOneAndUpdate(
          { parent: req.user._id },
          { $addToSet: { completedItems: itemIdentifier.trim() } },
          { new: true, runValidators: true }
        );
        if (!child) {
          return res.status(404).json({ message: "Child profile not found." });
        }

        return res.status(200).json({
          message: "Item marked as learned.",
          itemIdentifier: itemIdentifier.trim(),
          isCompleted: true,
          completedItems: child.completedItems || [],
          ...getModuleProgress(child),
        });
      } catch (error) {
        if (error.name === "ValidationError") {
          return res.status(400).json({
            message: error.message || "Invalid learning progress.",
          });
        }
        console.error("Complete progress item error:", error.message);
        return res.status(500).json({
          message: "Could not update learning progress.",
        });
      }
    }
  );

  router.get(
    "/me/dashboard",
    authMiddleware,
    parentRoleMiddleware,
    async (req, res) => {
      try {
        const timezone = req.query.timezone;
        if (typeof timezone !== "string") {
          return res.status(400).json({
            message: "A valid IANA timezone is required in the timezone query parameter.",
          });
        }

        const localDate = getLocalDate(nowProvider(), timezone);
        const child = await ChildModel.findOne({ parent: req.user._id });
        if (!child) {
          return res.status(404).json({ message: "Child profile not found." });
        }

        const totals = await LearningSessionModel.aggregate([
          {
            $match: {
              child: child._id,
              timezone,
              localDate,
            },
          },
          {
            $group: {
              _id: null,
              totalSeconds: { $sum: "$activeDurationSeconds" },
            },
          },
        ]);
        const todayLearningSeconds = totals[0]?.totalSeconds || 0;
        const dailyGoalMinutes = ALLOWED_DAILY_GOALS.includes(
          Number(req.user.dailyGoalMinutes)
        )
          ? Number(req.user.dailyGoalMinutes)
          : undefined;

        return res.status(200).json({
          dashboard: getDashboardMetrics({
            child,
            localDate,
            timezone,
            todayLearningSeconds,
            dailyGoalMinutes,
          }),
        });
      } catch (error) {
        if (error instanceof LearningSessionValidationError) {
          return res.status(400).json({ message: error.message });
        }
        console.error("Get learning dashboard error:", error.message);
        return res.status(500).json({
          message: "Could not retrieve learning dashboard.",
        });
      }
    }
  );

  router.post(
    "/me/progress/modules/complete",
    authMiddleware,
    parentRoleMiddleware,
    async (req, res) => {
      try {
        const { moduleId } = req.body || {};
        if (typeof moduleId !== "string" || !MODULE_IDS.includes(moduleId)) {
          return res.status(400).json({
            message: `moduleId must be one of: ${MODULE_IDS.join(", ")}.`,
          });
        }

        const child = await ChildModel.findOne({ parent: req.user._id });
        if (!child) {
          return res.status(404).json({ message: "Child profile not found." });
        }

        if (
          ["alphabets", "numbers"].includes(moduleId) &&
          !child.prologueCompleted
        ) {
          return res.status(403).json({
            message: "Complete the Prologue before completing this module.",
          });
        }

        if (moduleId === "prologue") {
          if (
            !child.prologueCompleted &&
            !hasCompletedAllPrologue(child.completedItems)
          ) {
            return res.status(409).json({
              message:
                "Complete all Prologue learning items before recording Prologue completion.",
            });
          }
          child.prologueCompleted = true;
        } else {
          if (!Array.isArray(child.completedModules)) {
            child.completedModules = [];
          }
          if (!child.completedModules.includes(moduleId)) {
            child.completedModules.push(moduleId);
          }
        }

        if (!Array.isArray(child.moduleProgress)) {
          child.moduleProgress = [];
        }
        const existingProgress = child.moduleProgress.find(
          (progress) => progress.moduleId === moduleId
        );
        if (existingProgress) {
          existingProgress.completed = true;
          existingProgress.lastUpdatedAt = new Date();
        } else {
          child.moduleProgress.push({
            moduleId,
            currentIndex: 0,
            currentItemId: null,
            completed: true,
            lastUpdatedAt: new Date(),
          });
        }

        await child.save();
        return res.status(200).json({
          message: "Module completion recorded.",
          progress: getModuleProgress(child),
        });
      } catch (error) {
        if (error.name === "ValidationError") {
          return res.status(400).json({
            message: error.message || "Invalid module progress.",
          });
        }
        console.error("Complete learning module error:", error.message);
        return res.status(500).json({
          message: "Could not record module completion.",
        });
      }
    }
  );

  router.put(
    "/me/progress/modules/:moduleId",
    authMiddleware,
    parentRoleMiddleware,
    async (req, res) => {
      try {
        const { moduleId } = req.params;
        if (!MODULE_IDS.includes(moduleId)) {
          return res.status(400).json({
            message: `moduleId must be one of: ${MODULE_IDS.join(", ")}.`,
          });
        }

        const {
          currentIndex,
          currentItemId,
          completed = false,
          updatedAt,
          checkpoint,
        } = req.body || {};
        if (!Number.isInteger(currentIndex) || currentIndex < 0) {
          return res.status(400).json({
            message: "currentIndex must be a non-negative integer.",
          });
        }
        if (
          currentItemId !== undefined &&
          currentItemId !== null &&
          (typeof currentItemId !== "string" ||
            currentItemId.length > 160)
        ) {
          return res.status(400).json({
            message: "currentItemId must be a string or null.",
          });
        }

        const child = await ChildModel.findOne({ parent: req.user._id });
        if (!child) {
          return res.status(404).json({ message: "Child profile not found." });
        }

        if (!Array.isArray(child.moduleProgress)) {
          child.moduleProgress = [];
        }
        const existing = child.moduleProgress.find(
          (progress) => progress.moduleId === moduleId
        );
        const incomingTime =
          typeof updatedAt === "string" ? Date.parse(updatedAt) : NaN;
        const existingTime = existing?.lastUpdatedAt
          ? new Date(existing.lastUpdatedAt).getTime()
          : 0;
        const shouldApply =
          Number.isNaN(incomingTime) || incomingTime >= existingTime;

        if (shouldApply) {
          const savedProgress = {
            moduleId,
            currentIndex,
            currentItemId: currentItemId || null,
            completed: Boolean(completed),
            lastUpdatedAt: new Date(
              Number.isNaN(incomingTime) ? Date.now() : incomingTime
            ),
          };
          if (checkpoint && typeof checkpoint === "object") {
            const validAnswers = Array.isArray(checkpoint.answers)
              ? checkpoint.answers
                  .filter(
                    (answer) =>
                      answer &&
                      typeof answer.questionId === "string" &&
                      typeof answer.itemId === "string" &&
                      ["pending", "correct", "wrong", "skipped"].includes(
                        answer.status
                      )
                  )
                  .map((answer) => ({
                    questionId: answer.questionId,
                    itemId: answer.itemId,
                    status: answer.status,
                  }))
              : [];
            savedProgress.checkpoint = {
              batchId:
                typeof checkpoint.batchId === "string"
                  ? checkpoint.batchId
                  : null,
              itemIds: Array.isArray(checkpoint.itemIds)
                ? checkpoint.itemIds.filter((id) => typeof id === "string")
                : [],
              questionOrder: Array.isArray(checkpoint.questionOrder)
                ? checkpoint.questionOrder.filter((id) => typeof id === "string")
                : [],
              currentQuestionIndex: Number.isInteger(
                checkpoint.currentQuestionIndex
              )
                ? checkpoint.currentQuestionIndex
                : 0,
              answers: validAnswers,
              completed: Boolean(checkpoint.completed),
              introductionShown: Boolean(checkpoint.introductionShown),
              lastUpdatedAt: new Date(
                typeof checkpoint.updatedAt === "string" &&
                  !Number.isNaN(Date.parse(checkpoint.updatedAt))
                  ? checkpoint.updatedAt
                  : incomingTime
              ),
            };
          }
          if (existing) {
            Object.assign(existing, savedProgress);
          } else {
            child.moduleProgress.push(savedProgress);
          }
          await child.save();
        }

        return res.status(200).json({
          message: shouldApply
            ? "Learning position saved."
            : "A newer learning position is already saved.",
          progress: getModuleProgress(child),
        });
      } catch (error) {
        if (error.name === "ValidationError") {
          return res.status(400).json({
            message: error.message || "Invalid module progress.",
          });
        }
        console.error("Update learning position error:", error.message);
        return res.status(500).json({
          message: "Could not save learning position.",
        });
      }
    }
  );

  return router;
}

module.exports = createLearningRouter();
module.exports.createLearningRouter = createLearningRouter;
module.exports.updateStreaks = updateStreaks;
