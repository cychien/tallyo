import { test } from "vitest";

test.todo("A6 29:59 idle continues the session, 30:01 starts a new one");
test.todo("A6 the 24 h cap starts a new session");
test.todo("A6 a mid-visit utm or click-id change starts a new session; a reload of the same tagged URL does not");
test.todo("A6/D51 a mid-visit bare external referrer (another site, a second tab) does not start a session");
test.todo("A6 a session crossing local midnight stays one session");
test.todo("A22 a purchase after a payment gateway's return (ECPay, NewebPay, LINE Pay, Stripe) or a login provider's is credited to the source that brought the visitor, within the visit and after more than 30 minutes at the gateway");
test.todo("A4 the same browser after 90 days is the same anonymous id");
