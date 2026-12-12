# Apple Health sync

Web apps can't read Apple Health (HealthKit) directly. MyMeal Compass instead accepts data that **you** send from an Apple Shortcut on your iPhone, using a personal token. Nothing is read unless you set this up, and you choose exactly which data types the Shortcut sends.

## 1. Create a token

In the app, open **Settings → Apple Health → Create a sync token** and copy the token. It starts with `mmc_` and is shown only once (the server keeps only a hash). You can have up to 5 active tokens and revoke any of them at any time.

## 2. Build the Shortcut

In the **Shortcuts** app, create a new shortcut:

1. **Find Health Samples** where *Type* is *Weight*, *Start Date* is *today*, *Sort by* *Start Date*, *Limit* 1. Repeat for any other types you want (Steps, Exercise Minutes, Water, Sleep, Body Fat Percentage, Waist Circumference). For daily totals such as steps, use **Find Health Samples → Calculate Statistics → Sum**.
2. **Get Contents of URL**:
   - URL: `https://<your-domain>/api/integrations/health` (shown in Settings with a copy button)
   - Method: **POST**
   - Headers: `Authorization` = `Bearer <your token>`
   - Request Body: **JSON**, with a key `samples` (Array) containing one Dictionary per value.
3. Optional: **Show Result** to see what was saved.

Each sample is:

| Field | Required | Example | Notes |
| --- | --- | --- | --- |
| `type` | Yes | `weight` | `weight`, `body_fat`, `waist`, `steps`, `exercise_minutes`, `water`, `sleep` |
| `value` | Yes | `206.2` | A number |
| `unit` | No | `lb` | weight: `kg` (default), `lb`, `st`; waist: `cm` (default), `in`; water: `ml` (default), `L`, `fl oz`, `cup`; sleep: hours (default) or `min`; exercise: minutes (default) or `hr`; body fat: `%` or a fraction like `0.24` |
| `date` | Yes | `2026-12-12` | `YYYY-MM-DD`, an ISO date-time, or the Shortcuts format `Dec 12, 2026 at 7:05 AM`. Converted to your time zone in the app |
| `id` | No | `9F1C…` | A unique id for the sample, so re-sending the same weight doesn't add it twice |

Example body:

```json
{
  "samples": [
    { "type": "weight", "value": 206.2, "unit": "lb", "date": "2026-12-12", "id": "hk-weight-2026-12-12" },
    { "type": "steps", "value": 8421, "date": "2026-12-12" },
    { "type": "water", "value": 1.8, "unit": "L", "date": "2026-12-12" },
    { "type": "sleep", "value": 435, "unit": "min", "date": "2026-12-12" }
  ]
}
```

The response says what was saved and how many samples were rejected:

```json
{ "saved": { "weight": 1, "steps": 1, "water": 1, "sleep": 1 }, "rejected": 0 }
```

## 3. Automate it

In **Shortcuts → Automation → New Personal Automation → Time of Day**, run the shortcut every morning (or evening), and turn off *Ask Before Running*.

## How the data is used

- **Weight** is added as a weigh-in (once per `id`). The 7-day average, charts and reports use it like any manual weigh-in. Your calorie targets never change because of it.
- **Steps, exercise, water and sleep** replace that day's value in your daily check-in; the last value sent for a day wins.
- **Body fat and waist** replace that day's body measurement.
- Values outside plausible ranges (for example a 5 kg weight) and future dates are rejected.
- Limits: 500 samples per request, 60 requests per hour per user.
- Revoking a token in Settings stops it immediately. Deleting your account removes all synced data.

On Android or other devices, enter the same values in **Progress → Daily check-in**.
