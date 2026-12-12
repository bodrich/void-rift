# Звуки VOID RIFT

В папке [src/audio](../src/audio) находятся 19 оригинальных файлов Ogg Vorbis от Kenney. Автор выпустил оба набора под [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| Набор | Сэмплы |
| --- | --- |
| [Impact Sounds](https://kenney.nl/assets/impact-sounds) | impactGlass_heavy_002, impactGlass_medium_000, impactMetal_heavy_000, impactMetal_heavy_002, impactMetal_heavy_004, impactMining_002 |
| [Sci-fi Sounds](https://kenney.nl/assets/sci-fi-sounds) | explosionCrunch_000, explosionCrunch_002, explosionCrunch_004, forceField_002, forceField_004, impactMetal_003, laserLarge_001, laserLarge_003, laserSmall_002, lowFrequency_explosion_000, lowFrequency_explosion_001, spaceEngineLarge_001, thrusterFire_002 |

Файлы получены из [Open Game SFX Index](https://github.com/Mcamento8/open-game-sfx-index/blob/main/SOURCES.md). При добавлении контрольная сумма SHA-256 каждого файла сверена с каталогом.

## Звук в версии 0.5

В игру включены 14 из этих 19 записей. Пять тональных эффектов из серий `laserLarge`, `laserSmall` и `forceField` оставлены в исходной папке для истории. В автономный HTML они не попадают.

[Синтезатор](../src/timbre.js) готовит ещё 15 звуков в [фоновом потоке](../src/timbre.worker.js). Импульсы, короткие разряды, металлические резонансы и гул разрушения генерируются как PCM с частотой 32 кГц. Для повторных выстрелов используются разные варианты. Если браузер не может прочитать Ogg Vorbis, эти слои, синтезированный двигатель и музыка продолжают работать.

[Сэмплер](../src/samples.js) запускает записи только после взаимодействия со страницей. Он управляет длительностью, скоростью, фильтрами, стереопанорамой и отражениями внутри корпуса. Положение цели на экране определяет направление звука. С расстоянием снижаются громкость и верхняя частота фильтра, появляется небольшая задержка.

[Двигатели и музыка](../src/ambience.js) работают на независимых шинах. Тяга, форсаж и поворот меняют спектр и баланс каналов. [Микшер](../src/sound.js) приглушает фон при выстреле и ограничивает совместные пики нескольких событий. Уровни музыки и эффектов можно настроить независимо.

[Запись боя со звуком](eclipse.mp4) сделана в браузере. Звуковая дорожка получена с выхода микшера игры.
