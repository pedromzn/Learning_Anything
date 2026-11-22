@AGENTS.md

The skills live in `.claude/skills/`: `create-course` (the step by step and the instructions for each role, with format
references in `create-course/reference/`), `continue-course` and `answer-questions`. Use the skill that matches what the
person asks; `AGENTS.md` is the summary that always applies. Validate every file with `node .learning/validate.mjs`.
