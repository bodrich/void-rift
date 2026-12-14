# Звуки VOID RIFT

[К игре](../README.md) · [Источники звуков](#реестр-записей)

## Музыка

Партии синтезируются во время игры. [Контроллер](../src/ambience.js) переключает аранжировки из [партитуры](../src/score.js) при выходе из ангара, начале боя, повреждениях и завершении рейса.

## Реестр записей

В [банке звуков](../src/audio) собраны записи Kenney и фрагмент композиции Synth-thetic.

### Текстура неба

[Synth-thetic, Steller Dreams](https://opengameart.org/content/steller-dreams) · [исходный FLAC](https://opengameart.org/sites/default/files/steller_dreams.flac) · [игровой экспорт](../src/audio/stellar.ogg).

Исходник получен 12 декабря 2026 года отдельным файлом 24 бит / 48 кГц, 153,6 с. Для тихих тем взят интервал 00:02–00:16. Убраны низкие частоты, выделена воздушная составляющая. Начало и конец сведены до нуля. В игре фрагмент подстраивается под аккорд и затухает до следующего вступления. Можно воспроизвести обработку в FFmpeg 7.1 по следующей команде. При повторном кодировании серийный номер потока Vorbis может отличаться.

```sh
ffmpeg -ss 2 -t 14 -i steller_dreams.flac \
  -af "highpass=f=185,highpass=f=205,lowpass=f=7800,afade=t=in:d=2.4,afade=t=out:st=10.8:d=3.2,loudnorm=I=-18:TP=-2:LRA=7" \
  -ar 32000 -c:a libvorbis -q:a 4 stellar.ogg
```

| Файл | SHA-256 |
|---|---|
| steller_dreams.flac | `dc8a1f0e494b84b6b2124ed66201dfc353b4121c234473db43b6fa7df43f8d88` |
| stellar.ogg | `bbb51523f232a04e74b82b3270a3192469de0c04bf7c25c77f22290231e15876` |

### Корпус, механизмы, двигатели и разрушения

В папке [src/audio](../src/audio) находятся 14 оригинальных файлов Ogg Vorbis от Kenney. Автор выпустил оба набора под [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| Набор | Сэмплы |
| --- | --- |
| [Impact Sounds](https://kenney.nl/assets/impact-sounds) | impactGlass_heavy_002, impactGlass_medium_000, impactMetal_heavy_000, impactMetal_heavy_002, impactMetal_heavy_004, impactMining_002 |
| [Sci-fi Sounds](https://kenney.nl/assets/sci-fi-sounds) | explosionCrunch_000, explosionCrunch_002, explosionCrunch_004, impactMetal_003, lowFrequency_explosion_000, lowFrequency_explosion_001, spaceEngineLarge_001, thrusterFire_002 |

Источники файлов Kenney приведены в [каталоге](https://github.com/Mcamento8/open-game-sfx-index/blob/main/SOURCES.md). В игре высота, фильтры, панорама и длительность звуков меняются при воспроизведении.

| Запись Kenney | Набор | SHA-256 |
|---|---|---|
| [explosionCrunch_000.ogg](https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/main/audio/sci-fi-sounds/explosionCrunch_000.ogg) | sci-fi-sounds | `4b597d658d0ae101f0a030fbeea5fc3a4292ab85f017470a8254a8e7959cbd69` |
| [explosionCrunch_002.ogg](https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/main/audio/sci-fi-sounds/explosionCrunch_002.ogg) | sci-fi-sounds | `be2b8ddc62e4a24c91e2e77793de98549ce216faf2f323a917e7d6f34321ff97` |
| [explosionCrunch_004.ogg](https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/main/audio/sci-fi-sounds/explosionCrunch_004.ogg) | sci-fi-sounds | `9c3a1c73cadf0de5d5a578b31a264f20b1ac7cb6ec9bbd34a203f58402ea5390` |
| [impactGlass_heavy_002.ogg](https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/main/audio/impact-sounds/impactGlass_heavy_002.ogg) | impact-sounds | `4978654ac840ad519692d5d5ba48a8101cabce13b9a577be73ad589185e5e9ed` |
| [impactGlass_medium_000.ogg](https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/main/audio/impact-sounds/impactGlass_medium_000.ogg) | impact-sounds | `9252d50bfb85edb17d6073c4a7806e10cdb9de56d3dbfc93a4b9727146d2df6d` |
| [impactMetal_003.ogg](https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/main/audio/sci-fi-sounds/impactMetal_003.ogg) | sci-fi-sounds | `ef29c3943ee701616f65e3d596c13eb3ff6b11ca5b3ac01e7bc923366a5c6f76` |
| [impactMetal_heavy_000.ogg](https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/main/audio/impact-sounds/impactMetal_heavy_000.ogg) | impact-sounds | `e07045693e4a2b3d165c424e3dab4c781d9ff8880a386880ac89a51315d7f831` |
| [impactMetal_heavy_002.ogg](https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/main/audio/impact-sounds/impactMetal_heavy_002.ogg) | impact-sounds | `b914c8f1eb7c0f34bb165d7c77f4be0351f6be0660c13c53e65424e262e2c093` |
| [impactMetal_heavy_004.ogg](https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/main/audio/impact-sounds/impactMetal_heavy_004.ogg) | impact-sounds | `6d65b463c0555dd5be16b8db6d2cbe23a94e07a4637779b8ad17d0db3e500a87` |
| [impactMining_002.ogg](https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/main/audio/impact-sounds/impactMining_002.ogg) | impact-sounds | `059558ec751115ca6b1441e00f0adc837c1a3eeb0a066b109e0fd879fc5d0b0c` |
| [lowFrequency_explosion_000.ogg](https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/main/audio/sci-fi-sounds/lowFrequency_explosion_000.ogg) | sci-fi-sounds | `3cb48d86dab63140cfb9aaeea4d4a6846abaca5831d157d8adbec0490da26343` |
| [lowFrequency_explosion_001.ogg](https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/main/audio/sci-fi-sounds/lowFrequency_explosion_001.ogg) | sci-fi-sounds | `cdda50600a4928f2f1b8371224d53c171ac799c1cf2c30b11999508985250b3b` |
| [spaceEngineLarge_001.ogg](https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/main/audio/sci-fi-sounds/spaceEngineLarge_001.ogg) | sci-fi-sounds | `fcf4aec5587aa29cdb82fd24801ebd37accd57d61eb67683de8c48cb73ba899e` |
| [thrusterFire_002.ogg](https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/main/audio/sci-fi-sounds/thrusterFire_002.ogg) | sci-fi-sounds | `5f7731c30196d73777d62eec7cb36a28bf63852e70244057b7625b888e71a3a8` |

## Воспроизведение

При перелистывании глав и переходе в следующий сектор звучит короткий воздушный взмах. Его громкость регулируется ползунком «Эффекты». У повтора есть пауза в 290 мс, чтобы быстрые щелчки не складывались в треск.

[Синтезатор](../src/timbre.js) готовит ещё 16 звуков в [фоновом потоке](../src/timbre.worker.js). Импульсы, короткие разряды, металлические резонансы и гул разрушения генерируются как PCM с частотой 32 кГц. Для повторных выстрелов используются разные варианты. Если браузер не может прочитать Ogg Vorbis, эти слои, синтезированный двигатель и музыка продолжают работать.

[Сэмплер](../src/samples.js) запускает записи только после взаимодействия со страницей. Он управляет длительностью, скоростью, фильтрами, стереопанорамой и отражениями внутри корпуса. Положение цели на экране определяет направление звука. С расстоянием снижаются громкость и верхняя частота фильтра, появляется небольшая задержка.

[Двигатели и музыка](../src/ambience.js) работают на независимых шинах. Тяга, форсаж и поворот меняют спектр и баланс каналов. [Микшер](../src/sound.js) приглушает фон при выстреле и ограничивает совместные пики нескольких событий. Уровни музыки и эффектов можно настроить независимо.
