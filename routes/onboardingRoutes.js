const express = require("express");

const User = require("../models/User");
const Child = require("../models/Child");
const { protect } = require("../middleware/authMiddleware");
const { allowRoles } = require("../middleware/roleMiddleware");
const {
  SUPPORTED_LANGUAGES,
  EXPERIENCE_LEVELS,
  ALLOWED_DAILY_GOALS,
  DEFAULT_DAILY_GOAL_MINUTES,
} = require("../utils/learningStats");
const {
  OnboardingValidationError,
  validateOnboardingUpdates,
  getOnboardingProfile,
} = require("../utils/onboarding");

function createOnboardingRouter({
  UserModel = User,
  ChildModel = Child,
  authMiddleware = protect,
  parentRoleMiddleware = allowRoles("user"),
} = {}) {
  const router = express.Router();

  router.patch(
    "/onboarding",
    authMiddleware,
    parentRoleMiddleware,
    async (req, res) => {
      try {
        const updates = validateOnboardingUpdates(req.body);
        const user = await UserModel.findById(req.user._id);
        if (!user) {
          return res.status(404).json({ message: "User account not found." });
        }
        const child = await ChildModel.findOne({ parent: user._id });

        const currentProfile = getOnboardingProfile(user, child);
        const nextProfile = { ...currentProfile, ...updates };

        if (updates.onboardingCompleted === true) {
          const complete =
            SUPPORTED_LANGUAGES.includes(nextProfile.preferredLanguage) &&
            Number.isInteger(nextProfile.learnerAge) &&
            nextProfile.learnerAge >= 1 &&
            nextProfile.learnerAge <= 18 &&
            ALLOWED_DAILY_GOALS.includes(nextProfile.dailyGoalMinutes) &&
            EXPERIENCE_LEVELS.includes(nextProfile.previousLearningExperience);

          if (!complete) {
            return res.status(400).json({
              message:
                "Complete all onboarding preferences before setting onboardingCompleted to true.",
            });
          }

          user.preferredLanguage = nextProfile.preferredLanguage;
          user.learnerAge = nextProfile.learnerAge;
          user.dailyGoalMinutes = nextProfile.dailyGoalMinutes;
          user.previousLearningExperience =
            nextProfile.previousLearningExperience;
        }

        for (const field of [
          "preferredLanguage",
          "learnerAge",
          "dailyGoalMinutes",
          "previousLearningExperience",
          "onboardingCompleted",
        ]) {
          if (updates[field] !== undefined) {
            user[field] = updates[field];
          }
        }

        const childPreferencesChanged =
          updates.preferredLanguage !== undefined ||
          updates.learnerAge !== undefined;
        if (child && childPreferencesChanged) {
          if (updates.preferredLanguage !== undefined) {
            child.preferredLanguage = updates.preferredLanguage;
          }
          if (updates.learnerAge !== undefined) {
            child.age = updates.learnerAge;
          }
          await child.validate();
        }

        if (
          updates.dailyGoalMinutes === undefined &&
          !ALLOWED_DAILY_GOALS.includes(Number(user.dailyGoalMinutes))
        ) {
          user.dailyGoalMinutes = DEFAULT_DAILY_GOAL_MINUTES;
        }

        await user.validate();
        if (child && childPreferencesChanged) {
          await child.save();
        }
        await user.save();

        return res.status(200).json({
          message: "Onboarding preferences saved successfully.",
          user: {
            id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            ...getOnboardingProfile(user, child),
          },
        });
      } catch (error) {
        if (
          error instanceof OnboardingValidationError ||
          error.name === "ValidationError"
        ) {
          return res.status(400).json({
            message: error.message || "Invalid onboarding preferences.",
          });
        }

        console.error("Save onboarding preferences error:", error.message);
        return res.status(500).json({
          message: "Could not save onboarding preferences.",
        });
      }
    }
  );

  return router;
}

module.exports = createOnboardingRouter();
module.exports.createOnboardingRouter = createOnboardingRouter;
