# SEO ו-Google Search Console ל-RateUMate

## מה נבנה ב-version7

הבנייה (`npm run build` בתיקיית `frontend`) מריצה אחרי Vite את
`scripts/generate-seo.mjs`, שיוצר עמודי HTML סטטיים אמיתיים בתוך `dist`:

- `/most-beautiful-checkmates/` עמוד מרכזי מדורג לפי MBI.
- `/patterns/<slug>/` עמוד לכל דפוס מט עם דוגמה מאומתת מהמאגר.
- `/games/<slug>/` עמוד לכל אחד מ-7 המשחקים המפורסמים המאומתים, עם PGN מלא.
- `sitemap.xml` מלא עם כל העמודים. `robots.txt` כבר מצביע אליו.

הציונים והעמדות נלקחים מ-`frontend/src/library.ts` ומ-`frontend/src/exploreGames.ts`,
אז אין ציונים מומצאים. כשמוסיפים מט למאגר או משחק ל-Explore, מריצים בנייה מחדש
והעמודים מתעדכנים.

## חיבור Google Search Console אחרי פריסה

עושים את זה רק אחרי ש-version7 חי באתר, כי גוגל צריך לראות את העמודים החדשים.

1. נכנסים ל-Google Search Console עם חשבון הגוגל של בעל האתר.
2. מוסיפים נכס מסוג Domain: `rateumate.com`.
3. גוגל נותן רשומת TXT לאימות. מוסיפים אותה ב-Namecheap, ב-Advanced DNS של
   הדומיין, בדיוק כפי שגוגל מציג. לא מוחקים רשומות קיימות, במיוחד לא את
   רשומות ה-Resend (DKIM, SPF, MX).
4. מחכים כמה דקות ולוחצים Verify.
5. בתפריט Sitemaps מגישים: `https://rateumate.com/sitemap.xml`.
6. ב-URL Inspection בודקים את העמוד המרכזי
   `https://rateumate.com/most-beautiful-checkmates/` ולוחצים Request indexing.
   חוזרים על זה ל-2 עד 3 עמודי דפוסים חשובים, למשל smothered mate ו-Legal's mate.
   לא צריך לבקש אינדוקס לכל עמוד בנפרד, הסייטמפ עושה את זה.
7. אחרי שבוע-שבועיים בודקים ב-Performance אילו חיפושים מביאים הופעות וקליקים,
   ומחזקים את העמודים שמתחילים לזוז.

## מה לצפות

אינדוקס ראשון לוקח בדרך כלל ימים עד שבועות. תנועה יציבה מחיפוש נבנית בחודשים,
לא בימים. העמודים האלה הם הבסיס; בהמשך אפשר להוסיף עמוד לכל מט במאגר,
עמודי שחקנים, וכרטיס שיתוף עם תמונת OG ייחודית לכל מט.
