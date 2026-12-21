
INSERT OR IGNORE INTO admins(username,password_salt,password_hash,must_change_password)
VALUES ('admin','d789708bd2d8a35dccc43357f00286f2','c24641c7e7de18a72ff6106f0637a92b3e2e6b346d7a59e7b15d27e6821ce35a',1);

INSERT OR IGNORE INTO content_items(id,category,title,data,enabled,sort_order)
VALUES ('founders','membership','Founders Membership','{"description":"Be part of the beginning. Secure your founding rate for 12 months.","price":45,"unit":"/ week","tier":"Founders launch · 20 places only"}',1,7);

INSERT OR IGNORE INTO content_items(id,category,title,data,enabled,sort_order)
VALUES ('second-founders','membership','Second Founders','{"description":"A second opportunity to join the founding community. Secure your rate for six months.","price":50,"unit":"/ week","tier":"Second founders · 20 places only"}',1,7);

INSERT OR IGNORE INTO content_items(id,category,title,data,enabled,sort_order)
VALUES ('all-access','membership','All Access','{"description":"Unlimited access to all scheduled group classes.","price":55,"unit":"/ week","tier":"Full access"}',1,7);

INSERT OR IGNORE INTO content_items(id,category,title,data,enabled,sort_order)
VALUES ('three-classes','membership','3 Classes / Week','{"description":"Build consistency with three coached sessions each week.","price":45,"unit":"/ week","tier":"Most popular"}',1,7);

INSERT OR IGNORE INTO content_items(id,category,title,data,enabled,sort_order)
VALUES ('couples-combo','membership','Couples Combo','{"description":"A shared membership for two people to train, grow and stay accountable together.","price":90,"unit":"/ week","tier":"Train together"}',1,7);

INSERT OR IGNORE INTO content_items(id,category,title,data,enabled,sort_order)
VALUES ('two-classes','membership','2 Classes / Week','{"description":"A practical way to stay active, build strength and keep progressing.","price":35,"unit":"/ week","tier":"Build your rhythm"}',1,7);

INSERT OR IGNORE INTO content_items(id,category,title,data,enabled,sort_order)
VALUES ('drop-in','membership','Casual class drop-in','{"description":"One class. One session. Come experience the 2717 community.","price":25,"unit":"/ class","tier":"Just dropping in?"}',1,7);

INSERT OR IGNORE INTO content_items(id,category,title,data,enabled,sort_order)
VALUES ('functional-hiit','class','Functional HIIT','{"description":"High-energy intervals combining functional movements, conditioning and full-body effort. Work at your level and build capacity.","image":"assets/classes/functional-hiit.jpg"}',1,0);

INSERT OR IGNORE INTO content_items(id,category,title,data,enabled,sort_order)
VALUES ('strength','class','Strength Classes','{"description":"Build foundational strength through coached resistance training, movement quality and progressive challenges.","image":"assets/classes/strength-classes.jpg"}',1,1);

INSERT OR IGNORE INTO content_items(id,category,title,data,enabled,sort_order)
VALUES ('personal-training','class','Personal Trainer','{"description":"One-to-one coaching tailored to your goals, experience and training needs. Enquire to arrange a session.","image":"assets/classes/personal-training.jpg"}',1,2);

INSERT OR IGNORE INTO content_items(id,category,title,data,enabled,sort_order)
VALUES ('tuga-mativa','profile','Tuga Mativa','{"description":"A story of commitment, resilience and the value of showing up for the people around you. Tuga''s profile represents the strength that grows through consistency, hard work and community.","role":"Featured profile","image":""}',1,0);

INSERT OR IGNORE INTO content_items(id,category,title,data,enabled,sort_order)
VALUES ('ardie-savea','profile','Ardie Savea','{"description":"Known for his intensity, leadership and dedication on the rugby field, Ardie represents the pursuit of excellence, service and the importance of lifting those around you.","role":"Featured profile","image":""}',1,1);
