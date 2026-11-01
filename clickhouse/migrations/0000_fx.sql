-- FX: reports call tallyo_fx at query time to express revenue in the site's current currency.

CREATE TABLE IF NOT EXISTS fx_rates
(
    day Date,
    currency LowCardinality(String),
    per_usd Decimal(18, 8)
)
ENGINE = ReplacingMergeTree
ORDER BY (currency, day);

-- Each rate is valid from its day through the day before the next published one (ranges are
-- inclusive); the latest is open-ended, so an
-- event of a day whose rate is not published yet uses the most recent one.
CREATE DICTIONARY IF NOT EXISTS fx_dict
(
    currency String,
    valid_from Date,
    valid_to Date,
    per_usd Float64
)
PRIMARY KEY currency
SOURCE(CLICKHOUSE(QUERY '
    SELECT currency, day AS valid_from,
           leadInFrame(day, 1, toDate(''2149-06-07'')) OVER (PARTITION BY currency ORDER BY day
               ROWS BETWEEN CURRENT ROW AND 1 FOLLOWING) - 1 AS valid_to,
           toFloat64(per_usd) AS per_usd
    FROM {{database}}.fx_rates FINAL'))
LAYOUT(RANGE_HASHED())
RANGE(MIN valid_from MAX valid_to)
LIFETIME(MIN 300 MAX 600);

-- Units of `to` per one unit of `from` on `day`. Same currency is exactly 1.
CREATE FUNCTION IF NOT EXISTS tallyo_fx AS (from_ccy, to_ccy, day) ->
    if(from_ccy = to_ccy, 1.,
       dictGet('fx_dict', 'per_usd', to_ccy, day) / dictGet('fx_dict', 'per_usd', from_ccy, day));
