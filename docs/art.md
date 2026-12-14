## Флоты глав

Все 33 корабля кампании собраны в Three.js. У каждого есть свой [чертёж](../src/chapter-designs.js) с поперечными сечениями корпуса, положением мостика, двигателей и орудий. По одним и тем же сечениям строятся [модель](../src/chapter-yard.js) и [области столкновений](../src/patrol-profiles.js). Например, выстрел может пройти между балками «Эстакады».

- У кораблей [Атласа](screens/atlas-fleet.jpg) видны открытые фермы, поршни захватов, отбойники и жёлто-чёрная разметка доков.
- В основе силуэтов [Сольвейга](screens/solveig-fleet.jpg) лежат изогнутые крылья и раздвоенные приёмники. У «Белой тени» над палубой поднимаются две внешние дуги.
- На кораблях [Киновари](screens/cinnabar-fleet.jpg) красные броневые плиты закрывают медные трубки и теплообменники. Между створками «Красного карлика» видно раскалённое ядро.

Обзоры показывают игровые модели в одном ракурсе. Масштаб подобран отдельно для каждого корабля. В разделе [«Противники и награды»](screens/intel-15.jpg) можно вращать модель и приближать детали колёсиком мыши. Двойной щелчок возвращает весь корабль в кадр.

## Орбитальная станция «Атлас»

На [общем плане станции B2](screens/atlas-station.jpg) видны два жилых кольца. Они вращаются в разные стороны вокруг неподвижной башни. К башне крепятся четыре фермы с солнечными батареями. Между кольцами проходит маршрут малого шаттла, а второй шаттл огибает внешние причалы снизу.

У [башни и каждого кольца](../src/station.js) своя сетка. Окна, рамы доков, шлюзы и [остальные детали](../src/dock-works.js) входят в сетку соответствующей секции. Три канала общей карты высот хранят рельеф этих секций. При вращении колец поворачиваются и координаты выборки теней.

## Космические фоны

Фон [orbit.png](../src/orbit.png) создан встроенным инструментом image_gen. Итоговый запрос

```
Use case: stylized-concept
Asset type: landscape 16:9 immersive videogame outer space skybox background plate, widescreen 2048x1152, edge to edge artwork with no interface.
Create an exquisite cinematic AAA sci-fi environment matte painting viewed in orbit, on a deep midnight indigo starfield. A colossal dark, detailed alien planet partially cropped by the TOP RIGHT corner, shadowed except for a brilliantly thin glowing ice blue, periwinkle and white atmospheric crescent along its LOWER LEFT edge. The curve of this planet enters from the top edge around 57 percent across the image and exits the right edge around 42 percent down. Low sunlight cresting behind its rim makes a delicate white-blue light flare. Exquisite wispy luminous clouds swirl in the atmosphere. Below it, a very distant sweeping diagonal stream of scattered dark rocky asteroids with silver-blue rim light, tiny dusty debris and a gorgeous luminous textured haze of blue and violet nebula, diagonally lower-left to upper-right. A few larger jagged asteroids at far edges, some near the bottom right corner for scale. Layered, vast sense of depth and mystery. Rich navy black negative space on left half, sparse tiny twinkling silver pinpoint stars. Subtle accents of pink-violet gas near right edge. Keep bottom dark. Crisp details, sophisticated, realistic astrophotography, deep blacks, dramatic restrained lighting. Visual interest is on the right. Keep middle-right open empty space for a ship to be added later. 
Absolutely no spacecraft, no people, no structures, no vehicles, no text, no graphics, no lines, no borders, no logos. Avoid repetitive rocks and exaggerated fantasy.
```

Панорама [nebula.png](../src/nebula.png) для трёхмерного окружения создана встроенным инструментом image_gen по запросу

```
Use case: stylized-concept
Asset: 2:1 equirectangular full 360-degree outer space skydome panorama, 3072x1536. Create a realistic exquisite photographic deep space environment for a cinematic space flight simulation, subtle deep navy blue-black cosmos with delicate distant interstellar gas, a multitude of tiny unevenly scattered crisp stars and patches of almost black space. One sweeping dust lane winds in an elegant S-curve, with sculptural wisps of backlit nebula and intricate curling rifts of interstellar dust, diffused ice-blue starlight and small muted amber and deep copper-orange patches in the clouds. Moody, deep blacks, tremendous scale, rich fine astrophotography. Midground dark, most detail at the sides, low light suitable behind a bright foreground subject. Dark nearly black navy poles, seamless left and right edges. Entirely in outer space, stars in all directions. No planets, no sun, no spacecraft, no visible horizon, no terrain, no asteroids, no structures, no planets in the distance, no graphics or text. Edge-to-edge single sky texture.
```

## Карусель глав

Миниатюры планет отрендерены из [модели игры](../src/celestial.js). Фон первой главы использует исходную иллюстрацию Атласа с горизонтальным отражением. Два новых фона созданы встроенным ImageGen и сохранены в WebP для автономной сборки.

### [Кольца Сольвейга](../src/skies/solveig.webp)

```text
Use case: stylized-concept. Asset type: environment background for a space videogame, a single fullscreen 16:9 cinematic orbital panorama, landscape 2048x1152. Only the cosmos itself, painted edge to edge. AAA realistic celestial matte painting with rich physical atmospheric scattering, enormous depth, pinpoint distant stars, crisp natural microtexture. Asymmetric art direction for text-free wallpaper: keep the entire rightmost 42% of the composition dark quiet near-black indigo starfield with a little haze. The main spectacle is in the upper LEFT quadrant; in the middle and bottom keep the scene dark and atmospheric to leave room for a separately composited spacecraft.
Scene: High above the icy rings of Solveig. In the upper left a very large glacial teal gas giant tilted obliquely, its curved top is cropped by the top edge, its centre near (24% across, 9% down), lower limb at 41% down. Long silky pale aqua cyclonic storms, near-black teal night side facing us, brilliant icy mint rim light. A spectacular layered system of finely striated Saturn-like rings in foreshortened perspective cuts across the far left edge at mid-height, sweeps across the face of the planet and curves up past the top near 56% width. Thousands of crushed translucent ice particles, gaps and shadow bands, one small white sun glints through a gap in the rings near the planet's right limb. A delicate, wispy aurora of turquoise-blue gas drifts down the extreme left edge, a few scattered glints of icy debris. Saturated cyan, jade, sea green, blue-black. Luminous, mysterious, vast and cold. Absolutely no spaceships, no stations, no man-made structures, no people, no interface, no typography, logos, frames, borders, grids or watermarks. No painted foreground.
```

### [Сердце Киновари](../src/skies/cinnabar.webp)

```text
Use case: stylized-concept. Asset type: environment background for a space videogame, a single fullscreen 16:9 cinematic orbital panorama, landscape 2048x1152. Only the cosmos itself, painted edge to edge. AAA realistic celestial matte painting with rich physical atmospheric scattering, enormous depth, pinpoint distant stars, crisp natural microtexture. Asymmetric art direction for text-free wallpaper: keep the entire rightmost 42% of the composition dark quiet near-black indigo starfield with a little haze. The main spectacle is in the upper LEFT quadrant; in the middle and bottom keep the scene dark and atmospheric to leave room for a separately composited spacecraft.
Scene: Cinnabar, the ember world in eclipse. A massive ominous charcoal volcanic planet, cropped dramatically by the left and top edges, occupying the top left quadrant. Its rightmost edge near 40% of the image width, its lower limb crossing the left edge about halfway down. The extremely detailed fractured dark crust is veined by sparse thin fiery orange lava fissures, islands of cooling black rock and dark smoke. A fine fierce vermilion atmospheric rim blazes around its curve, with a concentrated crimson white sunrise on the upper right rim of that world. A small fully visible, dark backlit satellite with a glowing thin crescent, against a rich blood-red glowing wisp of nebula at 46% across and 12% down. Very small distant asteroid shards scattered obliquely along the left edge, ember reflections, vast scale. Rich color contrast between deep wine red nebula wisps, glowing red, orange highlights and blue-black void. Tense and dramatic. Absolutely no spaceships, no stations, no man-made structures, no people, no interface, no typography, logos, frames, borders, grids or watermarks. No painted foreground.
```

## Выбор усилений

На [карточках](screens/perk-catalog.jpg) светлый силуэт обозначает фрегат «Вектор», красный — противника, серый — астероид. Цвет редкости выделяет эффект усиления. Например, у «Веера» центральный заряд остаётся белым, два боковых окрашены в фиолетовый.

[Силуэты](../src/perk-silhouettes.js) рисуются в Canvas 2D на однотонном фоне в координатах 460 × 300. [Анимации](../src/perk-preview.js) показывают каждое усиление отдельно, без учёта снаряжения и других бонусов. При включённом уменьшении движения на карточке остаётся первый кадр с видимым эффектом.

## Дрон сопровождения D-01 (в резерве)

[Модель D-01 и анимация полёта](../src/drone.js) сохранены для будущего использования. В текущей версии игры дрон не появляется.

На [крупном плане](screens/drone.jpg) видны спаренная лазерная турель I, маркировка на левом борту и один маршевый двигатель между кормовыми обтекателями. На [архивном кадре боя](screens/drone-flight.jpg) дрон держится справа от «Вектора». На расстоянии надпись D-01 плавно исчезает, а две полосы цвета фуксии остаются видны.

В начале [ролика](drone.mp4) видно, как дрон удерживает позицию короткими импульсами. Для бокового смещения включаются два сопла одного борта, для разворота — два по диагонали. При торможении на переднем ходу и при реверсе работают два носовых сопла.
