import { test } from "vitest";

test.todo("A15 ClickHouse down for minutes: every event lands afterwards, exactly once");
test.todo("A15 a redelivered batch whose insert landed stores nothing twice");
test.todo("identify: first identify of an anonymous id wins; events after it in the same batch carry the user's person");
test.todo("D53 email: two browsers that send the same email hash become one person; a later identify(userId) on either makes the whole person that user, with every override target terminal");
test.todo("squash: after a run, persons match the reference with an empty pending table");
