-- Catálogo inicial (datos de referencia, no personales).
-- Alérgenos: los 14 de declaración obligatoria en la UE (Reglamento UE 1169/2011, anexo II).
-- Precios: ESTIMACIONES orientativas en céntimos por g / ml / ud; nunca se presentan como precio real.
-- Los datos de alérgenos de ingredientes procesados se marcan 'partial': el usuario debe verificar la etiqueta.

insert into public.allergens(code, name_es) values
 ('gluten','Cereales con gluten'),('crustaceans','Crustáceos'),('eggs','Huevos'),('fish','Pescado'),
 ('peanuts','Cacahuetes'),('soy','Soja'),('milk','Leche'),('nuts','Frutos de cáscara'),('celery','Apio'),
 ('mustard','Mostaza'),('sesame','Sésamo'),('sulphites','Sulfitos'),('lupin','Altramuces'),('molluscs','Moluscos');

insert into public.ingredients(name, category, default_unit, allergen_data_status, est_price_minor_per_unit) values
 ('Arroz','pantry','g','complete',0.15),('Pasta','pantry','g','partial',0.18),('Harina de trigo','pantry','g','complete',0.09),
 ('Pan','bakery','ud','partial',110),('Avena','pantry','g','partial',0.25),('Lentejas','pantry','g','complete',0.30),
 ('Garbanzos cocidos','pantry','g','partial',0.35),('Huevo','dairy_eggs','ud','complete',25),('Leche','dairy_eggs','ml','complete',0.10),
 ('Yogur natural','dairy_eggs','ud','complete',30),('Queso rallado','dairy_eggs','g','partial',1.2),('Mantequilla','dairy_eggs','g','complete',1.0),
 ('Nata para cocinar','dairy_eggs','ml','partial',0.45),('Pechuga de pollo','meat_fish','g','complete',0.75),('Carne picada de ternera','meat_fish','g','complete',0.95),
 ('Merluza','meat_fish','g','complete',1.2),('Salmón','meat_fish','g','complete',1.6),('Atún en lata','pantry','g','partial',1.1),
 ('Gambas','meat_fish','g','complete',1.8),('Tofu','pantry','g','partial',0.9),('Tomate','produce','ud','complete',35),
 ('Tomate triturado','pantry','g','partial',0.20),('Cebolla','produce','ud','complete',25),('Ajo','produce','ud','complete',10),
 ('Pimiento rojo','produce','ud','complete',60),('Calabacín','produce','ud','complete',55),('Zanahoria','produce','ud','complete',15),
 ('Patata','produce','g','complete',0.12),('Espinacas','produce','g','complete',0.6),('Lechuga','produce','ud','complete',80),
 ('Pepino','produce','ud','complete',45),('Apio','produce','ud','complete',90),('Limón','produce','ud','complete',30),
 ('Plátano','produce','ud','complete',25),('Manzana','produce','ud','complete',35),('Fresas','produce','g','complete',0.6),
 ('Aguacate','produce','ud','complete',90),('Aceite de oliva','pantry','ml','complete',0.9),('Sal','pantry','g','complete',0.05),
 ('Pimienta negra','pantry','g','complete',2.0),('Caldo de verduras','pantry','ml','partial',0.25),('Salsa de soja','pantry','ml','partial',0.8),
 ('Mostaza','pantry','g','partial',0.6),('Semillas de sésamo','pantry','g','complete',1.5),('Nueces','pantry','g','complete',2.0),
 ('Almendras','pantry','g','complete',1.8),('Crema de cacahuete','pantry','g','partial',1.0),('Miel','pantry','g','complete',1.0),
 ('Vino blanco','pantry','ml','partial',0.5),('Tortillas de trigo','bakery','ud','partial',30),('Maíz dulce','pantry','g','partial',0.4),
 ('Frijoles negros cocidos','pantry','g','partial',0.35),('Mejillones','meat_fish','g','complete',0.6),('Orégano','pantry','g','complete',3.0);

insert into public.ingredient_allergens(ingredient_id, allergen_code, presence)
select i.id, a.code, a.presence from (values
 ('Pasta','gluten','contains'),('Pasta','eggs','may_contain'),('Harina de trigo','gluten','contains'),
 ('Pan','gluten','contains'),('Pan','sesame','may_contain'),('Avena','gluten','may_contain'),
 ('Huevo','eggs','contains'),('Leche','milk','contains'),('Yogur natural','milk','contains'),
 ('Queso rallado','milk','contains'),('Mantequilla','milk','contains'),('Nata para cocinar','milk','contains'),
 ('Merluza','fish','contains'),('Salmón','fish','contains'),('Atún en lata','fish','contains'),
 ('Gambas','crustaceans','contains'),('Tofu','soy','contains'),('Apio','celery','contains'),
 ('Caldo de verduras','celery','may_contain'),('Salsa de soja','soy','contains'),('Salsa de soja','gluten','contains'),
 ('Mostaza','mustard','contains'),('Semillas de sésamo','sesame','contains'),('Nueces','nuts','contains'),
 ('Almendras','nuts','contains'),('Crema de cacahuete','peanuts','contains'),('Crema de cacahuete','nuts','may_contain'),
 ('Vino blanco','sulphites','contains'),('Tortillas de trigo','gluten','contains'),('Mejillones','molluscs','contains')
) as a(name, code, presence) join public.ingredients i on i.name = a.name;

-- Recetas curadas (raciones base indicadas en servings)
create temporary table _r(title text, servings int, prep int, diff text, types text[], steps text[]) on commit drop;
insert into _r values
 ('Tortilla de patatas', 4, 40, 'medium', '{lunch,dinner}', '{"Pelar y cortar las patatas y la cebolla.","Freír a fuego medio en aceite hasta que estén tiernas.","Batir los huevos, mezclar con la patata escurrida y salar.","Cuajar en la sartén por ambos lados."}'),
 ('Lentejas estofadas', 4, 50, 'easy', '{lunch}', '{"Sofreír cebolla, ajo, zanahoria y pimiento.","Añadir las lentejas, el tomate y el caldo.","Cocer 35–40 min a fuego suave."}'),
 ('Pollo al limón con arroz', 4, 35, 'easy', '{lunch,dinner}', '{"Cocer el arroz.","Dorar el pollo en tiras con ajo.","Añadir zumo de limón, sal y pimienta; servir con el arroz."}'),
 ('Merluza al horno con patatas', 4, 45, 'easy', '{lunch,dinner}', '{"Hornear las patatas en rodajas con cebolla 20 min a 200 °C.","Colocar la merluza encima con ajo, aceite y limón.","Hornear 12–15 min más."}'),
 ('Pasta con tomate y atún', 4, 20, 'easy', '{lunch,dinner}', '{"Cocer la pasta.","Calentar el tomate triturado con ajo y orégano.","Añadir el atún y mezclar con la pasta."}'),
 ('Ensalada completa', 2, 10, 'easy', '{lunch,dinner}', '{"Lavar y cortar lechuga, tomate y pepino.","Añadir maíz y aliñar con aceite y sal."}'),
 ('Crema de calabacín', 4, 30, 'easy', '{dinner}', '{"Pochar cebolla, añadir calabacín y patata.","Cubrir con caldo y cocer 20 min.","Triturar con un chorrito de aceite."}'),
 ('Salmón con verduras salteadas', 2, 25, 'easy', '{dinner}', '{"Saltear pimiento, calabacín y zanahoria.","Marcar el salmón a la plancha.","Servir con limón."}'),
 ('Tofu salteado con arroz y sésamo', 2, 25, 'easy', '{lunch,dinner}', '{"Cocer el arroz.","Saltear el tofu en dados con verduras.","Añadir salsa de soja y sésamo."}'),
 ('Garbanzos con espinacas', 4, 20, 'easy', '{lunch}', '{"Sofreír ajo y cebolla.","Añadir espinacas y garbanzos cocidos con tomate.","Cocinar 10 min."}'),
 ('Tacos de frijoles y aguacate', 2, 15, 'easy', '{dinner}', '{"Calentar los frijoles con cebolla.","Rellenar las tortillas con frijoles, aguacate, tomate y maíz."}'),
 ('Porridge de avena con plátano', 2, 10, 'easy', '{breakfast}', '{"Cocer la avena en leche 5 min.","Servir con plátano en rodajas y miel."}'),
 ('Tostadas con tomate y aceite', 2, 5, 'easy', '{breakfast}', '{"Tostar el pan.","Rallar tomate encima, aceite y sal."}'),
 ('Yogur con fruta y nueces', 1, 3, 'easy', '{breakfast,snack}', '{"Servir el yogur con fruta troceada y nueces."}'),
 ('Macarrones gratinados', 4, 35, 'easy', '{lunch,dinner}', '{"Cocer la pasta.","Preparar salsa con carne picada, cebolla y tomate.","Mezclar, cubrir con queso y gratinar."}'),
 ('Gambas al ajillo con arroz', 2, 20, 'easy', '{dinner}', '{"Cocer el arroz.","Dorar ajo en aceite, añadir las gambas 2–3 min.","Servir con el arroz."}');

insert into public.recipes(is_curated, title, servings, prep_min, difficulty, meal_types, steps)
select true, title, servings, prep, diff, types, steps from _r;

insert into public.recipe_ingredients(recipe_id, ingredient_id, quantity, unit)
select r.id, i.id, x.q, x.u from (values
 ('Tortilla de patatas','Patata',800,'g'),('Tortilla de patatas','Huevo',6,'ud'),('Tortilla de patatas','Cebolla',1,'ud'),('Tortilla de patatas','Aceite de oliva',150,'ml'),('Tortilla de patatas','Sal',5,'g'),
 ('Lentejas estofadas','Lentejas',320,'g'),('Lentejas estofadas','Cebolla',1,'ud'),('Lentejas estofadas','Ajo',2,'ud'),('Lentejas estofadas','Zanahoria',2,'ud'),('Lentejas estofadas','Pimiento rojo',1,'ud'),('Lentejas estofadas','Tomate triturado',200,'g'),('Lentejas estofadas','Caldo de verduras',1000,'ml'),('Lentejas estofadas','Aceite de oliva',30,'ml'),
 ('Pollo al limón con arroz','Pechuga de pollo',600,'g'),('Pollo al limón con arroz','Arroz',320,'g'),('Pollo al limón con arroz','Limón',2,'ud'),('Pollo al limón con arroz','Ajo',2,'ud'),('Pollo al limón con arroz','Aceite de oliva',30,'ml'),('Pollo al limón con arroz','Pimienta negra',2,'g'),
 ('Merluza al horno con patatas','Merluza',700,'g'),('Merluza al horno con patatas','Patata',700,'g'),('Merluza al horno con patatas','Cebolla',1,'ud'),('Merluza al horno con patatas','Ajo',2,'ud'),('Merluza al horno con patatas','Limón',1,'ud'),('Merluza al horno con patatas','Aceite de oliva',50,'ml'),
 ('Pasta con tomate y atún','Pasta',400,'g'),('Pasta con tomate y atún','Tomate triturado',400,'g'),('Pasta con tomate y atún','Atún en lata',160,'g'),('Pasta con tomate y atún','Ajo',1,'ud'),('Pasta con tomate y atún','Orégano',2,'g'),
 ('Ensalada completa','Lechuga',1,'ud'),('Ensalada completa','Tomate',2,'ud'),('Ensalada completa','Pepino',1,'ud'),('Ensalada completa','Maíz dulce',100,'g'),('Ensalada completa','Aceite de oliva',20,'ml'),
 ('Crema de calabacín','Calabacín',3,'ud'),('Crema de calabacín','Patata',300,'g'),('Crema de calabacín','Cebolla',1,'ud'),('Crema de calabacín','Caldo de verduras',750,'ml'),('Crema de calabacín','Aceite de oliva',20,'ml'),
 ('Salmón con verduras salteadas','Salmón',300,'g'),('Salmón con verduras salteadas','Pimiento rojo',1,'ud'),('Salmón con verduras salteadas','Calabacín',1,'ud'),('Salmón con verduras salteadas','Zanahoria',1,'ud'),('Salmón con verduras salteadas','Limón',1,'ud'),
 ('Tofu salteado con arroz y sésamo','Tofu',250,'g'),('Tofu salteado con arroz y sésamo','Arroz',160,'g'),('Tofu salteado con arroz y sésamo','Pimiento rojo',1,'ud'),('Tofu salteado con arroz y sésamo','Salsa de soja',30,'ml'),('Tofu salteado con arroz y sésamo','Semillas de sésamo',10,'g'),
 ('Garbanzos con espinacas','Garbanzos cocidos',800,'g'),('Garbanzos con espinacas','Espinacas',300,'g'),('Garbanzos con espinacas','Cebolla',1,'ud'),('Garbanzos con espinacas','Ajo',2,'ud'),('Garbanzos con espinacas','Tomate triturado',200,'g'),
 ('Tacos de frijoles y aguacate','Tortillas de trigo',6,'ud'),('Tacos de frijoles y aguacate','Frijoles negros cocidos',400,'g'),('Tacos de frijoles y aguacate','Aguacate',1,'ud'),('Tacos de frijoles y aguacate','Tomate',1,'ud'),('Tacos de frijoles y aguacate','Maíz dulce',100,'g'),('Tacos de frijoles y aguacate','Cebolla',1,'ud'),
 ('Porridge de avena con plátano','Avena',100,'g'),('Porridge de avena con plátano','Leche',400,'ml'),('Porridge de avena con plátano','Plátano',2,'ud'),('Porridge de avena con plátano','Miel',20,'g'),
 ('Tostadas con tomate y aceite','Pan',1,'ud'),('Tostadas con tomate y aceite','Tomate',2,'ud'),('Tostadas con tomate y aceite','Aceite de oliva',20,'ml'),
 ('Yogur con fruta y nueces','Yogur natural',1,'ud'),('Yogur con fruta y nueces','Fresas',80,'g'),('Yogur con fruta y nueces','Nueces',15,'g'),
 ('Macarrones gratinados','Pasta',400,'g'),('Macarrones gratinados','Carne picada de ternera',400,'g'),('Macarrones gratinados','Cebolla',1,'ud'),('Macarrones gratinados','Tomate triturado',400,'g'),('Macarrones gratinados','Queso rallado',100,'g'),
 ('Gambas al ajillo con arroz','Gambas',300,'g'),('Gambas al ajillo con arroz','Arroz',160,'g'),('Gambas al ajillo con arroz','Ajo',4,'ud'),('Gambas al ajillo con arroz','Aceite de oliva',40,'ml')
) as x(recipe, ing, q, u)
join public.recipes r on r.title = x.recipe and r.is_curated
join public.ingredients i on i.name = x.ing;
