# conjoint

pip install -r requirements.txt 
flask --app wsgi db upgrade
flask --app wsgi run --debug

## Dataset Upload For Conjoint Setup

You can now upload a dataset from the **Create Survey** page using **Import Dataset & Run Survey**.

Supported file types:
- `.csv`
- `.json`

Rules:
- Columns/keys are treated as attributes.
- Unique values under each column/key become levels.
- At least 2 attributes with at least 2 levels each are required.
- Use concrete numeric values or ranges for measurable attributes like price; choose bands that fit the vehicle market and study audience.

After creating or importing a survey, open its details to add prohibited level pairs. These prevent two levels from appearing together in the same profile (for example, a premium brand with an entry-level price). Use restrictions only for combinations that respondents would find unrealistic; the survey checks that at least two valid profiles remain. If a restriction includes a price level, task generation uses the survey's discrete price levels instead of calculating price from the weighted price equation.

When a survey has a price attribute with levels (including numeric values and price bands), the backend assigns one of those configured levels using a weighted score of the other attributes. For surveys with a Brand, Manufacturer, or Make attribute, its default price weight is 50%; the remaining weight is shared by other attributes. Order brand tiers from economy to premium and price tiers from low to high. Adjust weights in the survey details. Explicit prohibited pairs can still be used when a combination must never appear.

The analysis dashboard sample can be initialized from the backend directory with `python scripts/seed_analysis_dashboard.py`. It uses the already imported car and pizza surveys, archives other surveys without deleting their data, and creates 20 test respondents for each of five personas in each active survey. Ranking columns are excluded from product attributes. Re-running the script replaces only those studies' test respondents.

CSV example:
```
Price,Battery,Brand
$20k-$30k,10h,Alpha
$30k-$40k,15h,Beta
$40k-$50k,20h,Gamma
```

JSON example (array of profiles):
```json
[
  { "Price": "$20k-$30k", "Battery": "10h", "Brand": "Alpha" },
  { "Price": "$30k-$40k", "Battery": "15h", "Brand": "Beta" },
  { "Price": "$40k-$50k", "Battery": "20h", "Brand": "Gamma" }
]
```

## Persona + LLM Simulation

You can now define personas and let an LLM take the conjoint survey on behalf of each persona.

### Configure models

Copy `conjoint-backend/.env.example` to `conjoint-backend/.env`. Set the provider API
keys and comma-separated model lists: `OPENAI_MODELS`, `ANTHROPIC_MODELS`,
`GEMINI_MODELS`, and/or `OLLAMA_MODELS`. For local models, start Ollama and use names
from `ollama list`. Keys stay on the backend.

From `conjoint-backend`, run `flask --app wsgi db upgrade` and restart the backend.

### Flow

1. Open **Run Persona**, create a persona, and select **Run model**.
2. Click **Run survey** for each persona. Change the model to run it again.
3. Use **Reuse run** to ask different models the same questions.
4. In **Analysis dashboard**, switch **Results model** to view that model's results.
   You can also expand **Run surveys with an LLM** to run existing personas there.
5. Open **Completed runs** to inspect an individual run or use model/persona/run
   filters on the Results page.

Each run records its provider and model. Older runs remain labeled as legacy;
synthetic responses and different models are kept separate in the dashboard.

See [LLM persona runs](conjoint-app/docs/llm-persona-runs.md) for configuration,
provider references, API parameters, and test commands.

w1:

For each persona - what was ranked highest. Top 3 attributes/levels - insights should be visual
it might be okay to see one chart at a time, flip through (not scroll) to next plots. Or a menu on the right to select the next chart?
We can have the most and least liked attribute and the level within them at the top or bottom
Consolidated view 
(product view - top 3 ranked and bottom 3 ranked attributes/levels)
Parallel coordinate display
try checking conjointly charts for comparisons
Rank wise distribution - which attribute goes first,second,etc.

w2:
- Provide numerical ranges where applicable (price range because low/high is generic and vehicle owners know people prefer low. Question is how low)
- Will have to do weighted mix and match of the attributes with levels. Doesn't make sense to have premium brand vehicle with low price. 
- Another panel where we provide what levels of attributes are most prefered, with a real life example of said product. Ex - low price, advanced safety, economy brand car - Prius. Photo of said product, optional.
-  Run the analysis against many different LLMs and compare results.
-  Ranking plot should be comparison wise among different persona for each attribute
  
w3:
- Shouldn't take that many tokens to generate an image with combination of most/least favored levels (experiment with LLMs to generate). But he is skeptical because using real world examples because paper.
- 