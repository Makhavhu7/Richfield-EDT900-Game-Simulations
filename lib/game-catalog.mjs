/**
 * Richfield EDT900 Game Simulations
 * ---------------------------------------------------------------
 * Server-side game catalogue and scoring rules for the five
 * published simulations.
 *
 * The browser renders the games from the JSON files in assets/data,
 * but every submitted answer is re-scored here so the points stored
 * against a user account cannot be faked from the browser console.
 *
 *   sim0 - 01_green-economy.json
 *   sim1 - 02_digital-data.json
 *   sim2 - 03_water-security.json
 *   sim3 - 04_sustainable-resources.json
 *   sim4 - 05_resilient-communities.json
 *
 * Each file: 3 stages, 5 questions, 4 points per question = 20.
 * Every option carries its own points (4 best / 2 partial / 0), so a
 * partially right answer still earns credit.
 *
 * File shapes supported:
 *   { simulation: { stages[] -> questions[] } }  - current format
 *   stages[] -> problems_list / levels_data[] -> problems - legacy
 */

export const SIM_ZERO_ID = "sim0";
export const SIM_ONE_ID = "sim1";
export const SIM_TWO_ID = "sim2";
export const SIM_THREE_ID = "sim3";
export const SIM_FOUR_ID = "sim4";

// Older names kept so existing imports keep working.
export const SIM_ZERO_MAKEUP_ID = SIM_THREE_ID;
export const SIM_ONE_MAKEUP_ID = SIM_FOUR_ID;

export const GAME_IDS = [
    SIM_ZERO_ID,
    SIM_ONE_ID,
    SIM_TWO_ID,
    SIM_THREE_ID,
    SIM_FOUR_ID
];

export const GAME_LABELS = {
    [SIM_ZERO_ID]: "Simulation 1",
    [SIM_ONE_ID]: "Simulation 2",
    [SIM_TWO_ID]: "Simulation 3",
    [SIM_THREE_ID]: "Simulation 4",
    [SIM_FOUR_ID]: "Simulation 5"
};

/**
 * Converts the current { simulation: {...} } file format into the
 * stages -> problems_list shape the catalogue (and quiz-games.js)
 * already understands. Legacy files are returned untouched.
 */
export function adaptSimulationFile(raw) {
    const sim = raw && typeof raw === "object" && raw.simulation;

    if (!sim || typeof sim !== "object" || !Array.isArray(sim.stages)) {
        return raw;
    }

    const where = sim.case_location || {};
    const location = [where.locality, where.province, where.country]
        .map(part => String(part ?? "").trim())
        .filter(Boolean)
        .join(", ");

    const perQuestion = Number(sim.scoring?.points_per_question_max) || 0;

    return {
        simulation_id: sim.id,
        title: sim.title,
        subtitle: sim.subtitle,
        module: sim.workshop || sim.organisation,
        simulation_type: sim.mode,
        game_currency: sim.currency,
        visitor_role: sim.visitor_role,
        data_classification: sim.data_classification,

        game_rules: {
            objective: Array.isArray(sim.instructions)
                ? sim.instructions.join(" ")
                : sim.subtitle,
            progression: sim.stages.map(stage => stage.mission || "")
        },

        end_game: {
            final_debrief: {
                question: sim.facilitator?.debrief_questions?.[0] || ""
            }
        },

        stages: sim.stages.map((stage, index) => ({
            stage_id: stage.id || "stage-" + (index + 1),
            stage_name: stage.title,
            difficulty: stage.difficulty
                ? "Difficulty " + stage.difficulty
                : "",
            africoin_per_problem: perQuestion,

            problems_list: (stage.questions || []).map(question => {
                const options = Array.isArray(question.options)
                    ? question.options
                    : [];

                const best =
                    options.find(option => option.is_correct) ||
                    options.find(
                        option => option.id === question.correct_option_id
                    );

                const feedback = { correct: question.explanation || best?.feedback || "" };
                const optionPoints = {};

                options.forEach(option => {
                    const key = String(option.id ?? "").toUpperCase();
                    feedback[key] = option.feedback || "";
                    optionPoints[key] = Number(option.points) || 0;
                });

                return {
                    problem_id: question.id,
                    title: question.title,
                    location,
                    character: sim.visitor_role,
                    ai_introduction: question.ai_introduction,
                    case_text: question.case_text,
                    scenario: question.scenario,
                    question: question.prompt,
                    options: options.map(option => ({
                        id: option.id,
                        text: option.text
                    })),
                    option_points: optionPoints,
                    correct_answer: question.correct_option_id || best?.id,
                    reward_africoin:
                        question.maximum_points ?? perQuestion,
                    feedback,
                    reflection_prompt: question.reflection_prompt
                };
            })
        }))
    };
}

function toNumber(value, fallback = 0) {
    const number = Number(value);

    return Number.isFinite(number)
        ? number
        : fallback;
}

function text(value, fallback = "") {
    const cleaned = String(value ?? "").trim();

    return cleaned || fallback;
}

function toAnswer(value) {
    return text(value).toUpperCase();
}

function listFrom(value) {
    return Array.isArray(value)
        ? value.filter(item => text(item))
        : [];
}

function optionPointsOf(raw) {
    if (!raw || typeof raw !== "object") {
        return null;
    }

    const map = {};

    Object.entries(raw).forEach(([key, value]) => {
        map[toAnswer(key)] = Math.max(0, toNumber(value));
    });

    return map;
}

function normaliseBadge(raw) {
    if (!raw || typeof raw !== "object") {
        return null;
    }

    return {
        name: text(raw.name, "Stage badge"),
        emoji: text(raw.emoji),
        tagline: text(raw.tagline),
        unlockCondition: text(raw.unlock_condition)
    };
}

/**
 * Turns the level / stage wrapper of one published file into the
 * common group shape the API and the admin views use.
 */
function buildGroup({
    key,
    order,
    name,
    emoji,
    difficulty,
    badge,
    focus,
    pointsPerQuestion,
    rawProblems,
    groupWord
}) {
    const problems = Array.isArray(rawProblems)
        ? rawProblems
        : [];

    const label = groupWord + " " + order;
    const fullLabel = name
        ? label + " · " + name
        : label;

    const questions = {};
    const questionIds = [];
    let maximum = 0;

    problems.forEach((problem, index) => {
        const id = text(
            problem.problem_id ?? problem.id,
            "Q" + (index + 1)
        );

        const points = toNumber(
            problem.reward_africoin ??
            problem.points ??
            pointsPerQuestion
        );

        const title = text(
            problem.title,
            "Problem " + id
        );

        questions[id] = {
            id,
            points,
            answer: toAnswer(problem.correct_answer),
            optionPoints: optionPointsOf(problem.option_points),
            title,
            label: fullLabel + " · " + title,
            groupKey: key,
            groupLabel: fullLabel,
            groupName: name,
            groupOrder: order,

            section: listFrom(
                problem.section_focus
            ).join(", ")
        };

        questionIds.push(id);
        maximum += points;
    });

    return {
        key,
        order,
        label,
        name,
        emoji: text(emoji),
        difficulty: text(difficulty),
        badge: normaliseBadge(badge),
        focus: text(focus),
        pointsPerQuestion: toNumber(pointsPerQuestion),
        maximum,
        questionCount: questionIds.length,
        questionIds,
        questions
    };
}

/** Builds one of the three published simulations. */
function buildGame(id, rawSource, {
    groupKey,
    groupField,
    groupWord,
    nameField
}) {
    const source = adaptSimulationFile(rawSource);

    if (!source || typeof source !== "object") {
        throw new Error(
            GAME_LABELS[id] + " data is missing or invalid."
        );
    }

    const rawGroups = source[groupField];

    if (!Array.isArray(rawGroups) || !rawGroups.length) {
        throw new Error(
            GAME_LABELS[id] +
            " data is missing its " +
            groupField +
            "."
        );
    }

    const progression = listFrom(
        source.game_rules?.progression ||
        source.game_rules?.difficulty_progression
    );

    const groups = rawGroups.map((group, index) => {
        return buildGroup({
            key: text(
                group[groupKey],
                "group-" + (index + 1)
            ),

            order: index + 1,
            name: text(group[nameField]),
            emoji: group.emoji,
            difficulty: group.difficulty,
            badge: group.badge,
            focus: progression[index] || "",

            pointsPerQuestion:
                group.africoin_per_problem ??
                group.africoin_per_correct_answer,

            rawProblems:
                group.problems_list ||
                group.problems,

            groupWord
        });
    });

    const questions = {};

    groups.forEach(group => {
        Object.entries(group.questions)
            .forEach(([questionId, question]) => {
                questions[questionId] = question;
            });
    });

    const maximum = groups.reduce(
        (total, group) => total + group.maximum,
        0
    );

    const questionCount = groups.reduce(
        (total, group) => total + group.questionCount,
        0
    );

    return {
        id,
        label: GAME_LABELS[id],
        title: text(source.title, GAME_LABELS[id]),
        subtitle: text(source.subtitle),
        module: text(source.module),
        simulationType: text(source.simulation_type),

        currency: text(
            source.scoring_currency ||
            source.game_currency,
            "AfriCOIN"
        ),

        maximum,
        questionCount,
        groupCount: groups.length,
        groups,
        questions,
        rules: source.game_rules || null,
        endGame: source.end_game || null
    };
}

/**
 * Builds the scoring catalogue from the published simulation files.
 * Every slot that receives a file becomes a playable game.
 *
 * @param {{ sim0: object, sim1: object, sim2: object, sim3?: object, sim4?: object }} data
 */
export function buildCatalog(data) {
    const games = {};

    GAME_IDS.forEach(id => {
        if (!data[id]) {
            return;
        }

        const source = adaptSimulationFile(data[id]);
        const usesLevels =
            !Array.isArray(source.stages) &&
            (Array.isArray(source.levels_data) || Array.isArray(source.levels));

        games[id] = buildGame(id, source, usesLevels
            ? {
                groupKey: "level_id",
                groupField: Array.isArray(source.levels_data)
                    ? "levels_data"
                    : "levels",
                groupWord: "Level",
                nameField: "level_name"
            }
            : {
                groupKey: "stage_id",
                groupField: "stages",
                groupWord: "Stage",
                nameField: "stage_name"
            });
    });

    const maximumTotal = Object.values(games).reduce(
        (total, game) => total + game.maximum,
        0
    );

    return {
        games,
        maximumTotal
    };
}

/** Scores one submitted answer for one of the published simulations. */
export function scoreSubmission(catalog, submission) {
    const gameId = text(submission?.gameId);
    const game = catalog?.games?.[gameId];

    if (!game) {
        return null;
    }

    const questionId = text(
        submission?.questionId ??
        submission?.scenarioId
    );

    const question = game.questions[questionId];

    if (!question) {
        return null;
    }

    const answer = toAnswer(submission?.answer);

    const correct =
        Boolean(question.answer) &&
        answer === question.answer;

    // Per-option points (4 best / 2 partial / 0) when the file has them,
    // otherwise all-or-nothing on the correct answer.
    const points = question.optionPoints
        ? Math.min(
            question.points,
            question.optionPoints[answer] ?? 0
        )
        : correct
            ? question.points
            : 0;

    return {
        gameId,
        questionId,
        kind: "problem",
        maximum: question.points,

        points,

        correct,
        answer,
        label: question.label,

        groupKey: question.groupKey,
        groupLabel: question.groupLabel
    };
}
