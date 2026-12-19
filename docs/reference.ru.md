# Справочник Pulsar

## Платформы

| Платформа           | Ассеты релиза | Статус                  |
| ------------------- | ------------- | ----------------------- |
| Linux x64           | да            | проверено               |
| Linux ARM64         | да            | собрано в CI            |
| macOS Apple Silicon | да            | проверено               |
| macOS Intel         | да            | собрано в CI            |
| Windows x64         | да            | проверено               |
| Windows ARM64       | да            | собрано в CI            |
| Android ARM64       | только APK    | проверено на устройстве |
| iOS Simulator       | из исходников | экспериментально        |

iOS экспериментальна: `pulsar build --target ios` требует macOS с Xcode, а CI только
собирает приложение и запускает его в симуляторе. На iPhone оно не запускалось,
а возможности платформы, такие как диалоги и уведомления, там не проверены.
«Собрано в CI» значит, что toolchain и ассеты
собираются и упаковываются, но на реальном железе их никто не запускал.

Документация — на [pulsarjs.org](https://pulsarjs.org). История релизов — в
[CHANGELOG.md](../CHANGELOG.md).

## Требования

- **Для CLI ничего.** `pulsar` — один файл с Bun внутри, поэтому ни Bun, ни Node
  ставить не нужно. Чтобы работать над самим Pulsar из исходников, нужен
  [Bun](https://bun.sh) ≥ 1.2.
- **Qt 6.8+** (на macOS — Qt **6.9.2+**: более старые 6.8.x линкуют удалённый
  фреймворк AGL) — только если вы собираете хост из исходников или используете
  `--slim`-toolchain (`pulsar build --slim` / `pulsar install --slim`).
  Обычный toolchain и сборки содержат Qt, так что конечному пользователю
  ничего ставить не нужно; его платформенные зависимости (X11/Wayland,
  шрифты, драйверы GPU) по-прежнему берутся из системы. Для сборки из
  исходников нужен ещё модуль Qt WebSockets.

## Установка

### Из релиза (рекомендуется)

Готовые ассеты публикуются для всех десктопных целей из таблицы выше.

Linux / macOS:

```sh
curl -fsSL https://get.pulsarjs.org | sh
```

Windows:

```powershell
powershell -c "irm https://get.pulsarjs.org/install.ps1 | iex"
```

Bootstrap ставит CLI в `~/.local/share/pulsar` (или `%LOCALAPPDATA%\pulsar` в
Windows) и шим `pulsar` в `PATH`. Затем он запускает `pulsar install`, который
скачивает toolchain для платформы:

- по умолчанию: **fat** — со встроенным Qt, без настройки. Хост грузит Qt из
  бандла (через RPATH в Linux/macOS, либо из DLL рядом с exe в Windows), поэтому
  системный Qt не используется;
- `--slim` — без Qt, использует системный. Чтобы получить его через
  bootstrap, задайте `PULSAR_SLIM=1`.

Toolchain скачивается с GitHub Releases вместе с CLI; отдельно Qt не
устанавливается. Системный Qt 6.8+ нужен только при сборке фреймворка из
исходников или в режиме `--slim`.

### Из исходников

```sh
git clone https://github.com/riclud/pulsar
cd pulsar
bun install
cmake -S . -B build && cmake --build build   # собирает qml-host, bridge и launcher в build/bin/
bun cli/index.ts doctor   # проверка
```

Требуется CMake, компилятор C++20 и установленный Qt 6 dev
(`qmake`/`pkg-config`). См. «Сборка из исходников» ниже.

## Быстрый старт

```sh
pulsar create my-app      # по умолчанию UI на TypeScript (шаблоны: default, qml, windows, tray)
cd my-app
pulsar dev                # запуск с живой перезагрузкой
```

Структура `my-app`:

```
my-app/
  pulsar.json     # манифест приложения: id, окна, точка входа
  main.ts         # интерфейс + состояние + события, всё на TypeScript
  assets/icon.png
  package.json
  tsconfig.json
```

`main.ts`:

```ts
import { App, Button, Column, Header, Text } from "pulsar"

const app = new App()

app.store.set("count", 0)

app
  .window("main")
  .render(() =>
    Column(
      { fill: true },
      Header({ title: "Hello from Pulsar" }),
      Text({ size: 20, text: `Count: ${app.store.get("count")}` }),
      Button({ onClick: () => app.store.set("count", (app.store.get("count") as number) + 1) }, "+1"),
    ),
  )

app.run()
```

QML-файлов нет. `pulsar.json` задаёт параметры окна по умолчанию, поэтому
`new App()` можно вызывать без аргументов. Продвинутые пользователи могут
переключить окно на QML через `"ui": "ui/main.qml"` и начать с
`pulsar create my-app --template qml`.

## CLI

```
pulsar <command>

  create <name>  создать новое приложение (--template default|js|qml|windows|tray)
  install        скачать нативный toolchain для этой платформы (--android для APK)
  update         обновить CLI до последнего релиза
  dev            запуск с живой перезагрузкой (следит за исходниками)
  run            запустить приложение в текущем каталоге
  build          собрать один исполняемый файл (--target desktop|android|ios|portable, --runtime bun|quickjs)
  check          показать движок сборки и попадёт ли в неё Bun
  doctor         проверить toolchain (host, bridge, Qt, Bun)
  version        показать версию
  help           показать справку
```

Полезные флаги и алиасы:

| Команда         | Флаги                                                         |
| --------------- | ------------------------------------------------------------- |
| `create <name>` | `--template <t>`, `--dir <path>`, `--force`                   |
| `install`       | `--version <v>\|latest`, `--slim`, `--android`                |
| `build`         | `--out <dir>` / `-o <dir>`, `--slim`, `--target`, `--abi`     |
| `run`, `dev`    | env `PULSAR_APP` (каталог приложения), `PULSAR_WATCH` (`dev`) |
| `init`          | устаревший алиас `create` для текущего каталога               |

`pulsar build` пишет `dist/<name>` — один сжатый исполняемый файл с движком,
вашим приложением и (если не `--slim`) рантаймом Qt. Запуск: `./dist/<name>`.

### Движки

Приложение для компьютера работает на **QuickJS**, если его коду не нужен **Bun**.
Pulsar решает это при сборке, а `pulsar dev`, `pulsar run` и `pulsar build` всегда
используют один и тот же движок:

| Приложение                                                                          | Движок  | Bun в приложении              |
| ----------------------------------------------------------------------------------- | ------- | ----------------------------- |
| Использует API Pulsar и npm-пакеты на чистом JavaScript                             | QuickJS | нет                           |
| Импортирует API Node или Bun: `fs`, `child_process`, `bun:sqlite`, глобальный `Bun` | Bun     | да, около 40 МБ в сжатом виде |

`pulsar check` показывает выбор до сборки и объясняет его:

```
  engine: Bun, bundled into the app (adds about 40 MB)
    because of fs (from src/main.ts)
  to drop Bun, use Pulsar APIs in those places; to keep it quietly, set "runtime": { "desktop": "bun" }
```

Чтобы выбрать самому, задайте в `pulsar.json` `"runtime": { "desktop": "bun" }` или
`"quickjs"` либо передайте `--runtime`. С `"compat": "portable"`, который стоит у
приложений под Android, импорты Node и Bun считаются ошибкой.

`--runtime nerv` заменяет Bun на nerv — runtime поменьше, в котором есть модули
Node, глобальный `Bun` и `bun:sqlite`. `pulsar build` кладёт в приложение `nerv`
из `PULSAR_NERV` или из PATH, а само приложение собирает в один скрипт.
Приложения с нативными npm-пакетами с ним не работают, сборка скажет об этом.

Пакеты ставьте через npm, pnpm, yarn или Bun — как удобно. Если `node_modules` нет,
`pulsar dev` и `pulsar build` поставят их менеджером, чей lock-файл лежит в проекте,
или Bun внутри `pulsar`.

У точки входа может быть версия для платформы или движка. Для `"main": "src/main.ts"`
Pulsar ищет `main.desktop.ts`, затем `main.quickjs.ts` или `main.bun.ts` для
выбранного движка, затем `main.ts`; на Android — `main.android.ts` и `main.quickjs.ts`.
В коде узнать, где работает приложение, можно через `platform()`:

```ts
import { platform } from "pulsar"

const { os, kind, engine } = platform() // "linux" | "darwin" | "win32" | "android" | "ios", "desktop" | "mobile", "bun" | "quickjs"
```

Встроенный видеоплеер (FFmpeg, около 20 МБ) попадает в приложение, только если оно
использует `media`, `MediaPlayer`, `VideoOutput` или узел `Video`. Без него на десктопе видео
открываются в системном плеере, а в Android-приложении нет видеобэкенда. Чтобы решить
самому, задайте `"video": true` или `false` в `pulsar.json`. На Android плеер это
мультимедийный бэкенд FFmpeg из Qt; см. «Видео на Android» ниже.

#### Переменные окружения

`pulsar.json` может задать переменные окружения приложения. Каждый хост применяет их
при запуске, раньше, чем Qt или мультимедийный бэкенд их прочитают, на десктопе и на
Android:

```json
{ "env": { "QT_FFMPEG_DECODING_HW_DEVICE_TYPES": "none" } }
```

Имена и значения это строки; `pulsar check`, `pulsar dev` и `pulsar build` отклоняют
всё остальное. Переменная, уже заданная в окружении, например вашей оболочкой, главнее
манифеста. Для сборок в один файл манифест читается из самого исполняемого файла, так
что `env` работает и там.

### Живая перезагрузка

`pulsar dev` следит за исходниками. Когда вы сохраняете файл, он перезапускает
JavaScript и передаёт новое дерево в уже открытое окно, обычно меньше чем за
полсекунды. Окно остаётся на месте и сохраняет размер. Значения в сигналах и
`createState` начинаются заново, потому что код выполняется снова; то, что должно
сохраниться, держите в `storage`. Окна на QML создаются заново, чтобы подхватить свои
файлы.

### Android

На Android QuickJS и QML-хост работают в одном процессе, поэтому код должен быть
портативным: добавьте в `pulsar.json` `"targets": ["android"]` и
`"compat": "portable"`, затем:

```sh
pulsar build --target android
```

Первая сборка сама ставит в `PULSAR_HOME` всё нужное (один раз, ~2 ГБ): JDK 17,
Android SDK/NDK и бандл Qt for Android с host-инструментами. Результат —
`dist/<name>.apk` для `arm64-v8a` (minSdk 28, targetSdk 35).
`pulsar install --android` делает ту же установку без сборки, а
`pulsar check --target android` отсекает `node:`/`bun:` импорты до упаковки.

#### HTTPS на Android

TLS-бэкенду Qt на Android нужен OpenSSL 3, поэтому каждый APK несёт `libssl_3.so` и
`libcrypto_3.so` (OpenSSL 3.1.8 из android_openssl от KDAB; коммит и SHA-256 закреплены в
CLI). Без них `net.fetch` и `net.websocket` не откроют HTTPS. Уведомление — в
[`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).

#### Видео на Android

Приложение с `"video": true` или использующее `media`, `MediaPlayer`, `VideoOutput` или `Video`
получает в APK мультимедийный бэкенд FFmpeg из Qt (плагин и библиотеки libav\*, на
несколько МБ больше). Остальные приложения не растут. Без бэкенда Qt пишет «No
QtMultimedia backends found» и ничего не играет.

На некоторых телефонах аппаратное декодирование даёт зелёную или чёрную картинку
(Samsung S24 Ultra: «Error transferring the data to system memory: -38»), поэтому
Android-приложения с бэкендом по умолчанию декодируют программно. Заменить
эти значения можно через `env` в `pulsar.json`. Аппаратное декодирование (`mediacodec`)
пока непригодно: с этим бэкендом приложение падает на первом кадре
(у `QtSurfaceTextureListener` нет нативной реализации), так что оставьте программное.

`net.fetch` и потоковый `net.request` работают на Android: транспорт выполняется
в нативном хосте через QtNetwork. `net.websocket` требует модуль Qt WebSockets,
которого нет в текущем бандле Qt for Android: на устройстве вызов вернёт
`ERR_UNSUPPORTED` (на десктопе всё работает).

#### Dev-цикл на Android

```sh
pulsar dev --android
```

Первый запуск собирает dev-APK (`applicationId <id>.dev`, имя
`<name> (dev)`) и ставит его рядом с production. CLI поднимает сервер бандла,
прокидывает его на устройство через `adb reverse`, следит за каталогом
приложения и перезапускает его после правки (1–2 с). Нативные входы (C++ хоста,
манифест, CMake, id приложения) хешируются; при их изменении APK пересобирается
и переустанавливается. Флаги: `--device <serial>`, `--port <n>`,
`--no-install`, `--force-install`, `--no-keep-awake`.

Пока он запущен, из другого терминала можно смотреть и нажимать:

```sh
pulsar ui                 # дерево UI (JSON)
pulsar ui --geometry      # каждый узел с рамкой; EMPTY, CLIPPED, HIDDEN — что не на экране
pulsar state              # снимок store (JSON)
pulsar tap "Добавить"     # нажатие по тексту, пути или id
pulsar type "молоко" --into "Новая задача"
pulsar expect "молоко"    # ждать текст
pulsar shot --out shot.png
pulsar tap --at 540,1200          # координаты (QML-приложения, системный UI)
pulsar swipe 500 1200 500 400 --duration 250
pulsar key back                   # back, home, enter, ... или числовой код
pulsar ui --system                # uiautomator-дамп переднего плана
pulsar eval "6*7"                 # выполнить JS в работающем QuickJS
```

`pulsar shot` снимает весь экран через `adb`; `--window` снимает только окно
приложения по dev-каналу. Семантическим командам нужно дерево JS UI, поэтому
они работают для JS-окон, а не для приложений с `ui/main.qml`. `pulsar ui
--system` показывает дамп переднего окна (удобно для permission-диалогов), а
`--at`/`swipe`/`key` работают по координатам.

Те же команды управляют десктопной сессией `pulsar dev`. Там нажатие, наведение,
колесо и клавиши приходят в окно как настоящий ввод, поэтому наведение и нажатие ведут
себя как с мышью, а ваши собственные мышь и клавиатура не задействуются:

```sh
pulsar hover "Копировать"         # курсор над узлом (--leave уводит его из окна)
pulsar tap "Назад"                # настоящий клик; кнопки-иконки находятся по a11yLabel
pulsar scroll "Задачи" --dy 360   # колесо мыши, 120 на щелчок
pulsar keys "привет"              # по клавише в поле с фокусом
pulsar key ctrl+s                 # клавиши с модификаторами
```

### ИИ-агенты (MCP)

В [гайде по ИИ-агентам](guide-agents.ru.md) — настройка для каждого клиента, все инструменты и пример сессии.

`pulsar mcp` — сервер [Model Context Protocol](https://modelcontextprotocol.io) на stdio.
Агент запускает приложение без окна, читает дерево UI или скриншот, нажимает, вводит
текст и читает логи, а его правки исходников перезагружают приложение на лету. Для
Claude Code:

```sh
claude mcp add pulsar -- pulsar mcp
```

Для [opencode](https://opencode.ai) — командой в терминале или в `opencode.jsonc`:

```sh
opencode mcp add pulsar -- pulsar mcp
```

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "pulsar": { "type": "local", "command": ["pulsar", "mcp"] },
    },
  },
}
```

Инструменты: `pulsar_start` (`visible: true` открывает настоящее окно), `pulsar_ui`,
`pulsar_screenshot`, `pulsar_click`, `pulsar_hover`, `pulsar_scroll`, `pulsar_type`,
`pulsar_key`, `pulsar_back`, `pulsar_wait_for`, `pulsar_state`, `pulsar_eval`,
`pulsar_logs`, `pulsar_reload` и `pulsar_stop`.

Чтобы агент знал сам Pulsar, поставьте скилл. Это API, компоненты и вёрстка вашей
установленной версии, так что агенту не нужно искать по документации и GitHub:

```sh
pulsar skill            # в .claude/skills/pulsar этого проекта
pulsar skill --global   # для всех проектов
```

Claude Code и opencode читают `.claude/skills`; `--dir <путь>` кладёт скилл куда угодно.

Флоу-тесты могут использовать host API:

```ts
import { connect } from "../../cli/testing.ts"

const app = connect()

await app.tap({ text: "Добавить" })
await app.expect("1 задача")
await app.shot(".pulsar/shots/after.png")
```

Запуск: `bun flows/todo.ts`, пока работает `pulsar dev --android`.

Необработанная ошибка показывает полноэкранный overlay с кнопкой Reload. Пока
запущен dev-сервер, стек маппится обратно в ваши `.ts`-файлы и в терминале,
и в overlay.

Правки перезагружают приложение внутри процесса (~200 мс на устройстве):
JS-рантайм пересоздаётся, а store заполняется состоянием прошлой сессии.
JS-окна сохраняют свой view, QML-окна перезагружаются из `ui/main.qml`.
Так как store сохраняется, изменение начального `app.store.set` в коде
применится только после полного перезапуска (`pulsar dev` заново).

### iOS (экспериментально)

`pulsar build --target ios` собирает приложение для симулятора на macOS с Xcode.
Добавьте `"ios"` в `targets`, затем укажите в `PULSAR_IOS_QT` набор Qt for iOS, а в
`QT_HOST_PATH` — настольный Qt той же версии. На iPhone оно ещё не запускалось.

## Манифест — `pulsar.json`

Один файл управляет конфигурацией приложения и упаковкой.

```json
{
  "id": "com.example.myapp",
  "name": "my-app",
  "version": "1.0.0",
  "main": "main.ts",
  "icons": { "linux": "assets/icon.png", "macos": "assets/icon.icns", "windows": "assets/icon.ico" },
  "windows": [
    {
      "label": "main",
      "ui": "ui/main.qml",
      "width": 800,
      "height": 600,
      "title": "My App",
      "minWidth": 400,
      "minHeight": 300,
      "resizable": true,
      "frameless": false,
      "transparent": false,
      "icon": "assets/icon.png"
    }
  ],
  "permissions": [],
  "osPermissions": ["camera", "microphone"],
  "fileAssociations": [{ "ext": "md", "mime": "text/markdown", "name": "Markdown document" }],
  "protocols": [{ "scheme": "myapp" }],
  "singleInstance": true
}
```

| Поле               | Значение                                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | Reverse-DNS идентификатор; используется для каталогов data/config/cache приложения.                                                                           |
| `name`             | Отображаемое имя/имя вывода (оно же имя файла `dist/<name>`).                                                                                                 |
| `version`          | Версия приложения.                                                                                                                                            |
| `main`             | Точка входа бэкенда относительно манифеста (по умолчанию `main.ts`).                                                                                          |
| `icons`            | Пути к иконкам по платформам (используются упаковкой).                                                                                                        |
| `windows[]`        | Стартовые окна: `label`, `ui`, `width`, `height`, `title`, `minWidth`, `minHeight`, `maxWidth`, `maxHeight`, `resizable`, `frameless`, `transparent`, `icon`. |
| `permissions`      | Возможности, доступные приложению (см. [Разрешения](#разрешения)). Нет поля — все.                                                                            |
| `osPermissions`    | Runtime-разрешения ОС, которые попадут в манифест Android: `camera`, `microphone`, `location`, `notifications`, `storage`.                                    |
| `protocols`        | Свои URL-схемы (deep links), которые обрабатывает приложение.                                                                                                 |
| `fileAssociations` | Типы файлов, которые открывает приложение: `ext` (без точки), `mime`, `name`.                                                                                 |
| `singleInstance`   | Передавать второй запуск работающему экземпляру и выходить (по умолчанию `false`).                                                                            |
| `runtime`          | Движок для цели, например `{ "desktop": "bun" }`. См. [Движки](#dvizhki).                                                                                     |
| `video`            | Класть ли встроенный видеоплеер в сборку для ПК. По умолчанию — если приложение использует `media`.                                                           |
| `ignore`           | Дополнительные пути, не попадающие в сборку, в синтаксисе `.gitignore`.                                                                                       |

### Прозрачное окно и Hyprland

`"transparent": true` у окна делает фон прозрачным, включает frameless и рисует
скруглённую матовую подложку. Само размытие делает композитор; для Hyprland:

```ini
windowrulev2 = opacity 0.94 0.88,class:^(pulsar-host)$
windowrulev2 = blur,class:^(pulsar-host)$
windowrulev2 = rounding 18,class:^(pulsar-host)$
```

Класс окна проверяется через `hyprctl clients`. Без blur прозрачность тоже
работает, но матовый эффект слабее.

Сборка всегда пропускает `.git`, `node_modules`, `dist`, `build`, `.cache`,
`.pulsar`, `.env*` и `sync.db*`, а также учитывает корневой `.gitignore`
приложения. `ignore` добавляет шаблоны сверх этого; строка с `!` возвращает
путь, исключённый через `.gitignore`, но не встроенные исключения.

`App` берёт конфиг из первого окна манифеста; явные параметры, переданные в
`new App({...})`, переопределяют манифест.

### Нативное меню

```ts
app.setMenu([
  {
    label: "Файл",
    items: [
      { id: "new", label: "Новая задача", shortcut: "CmdOrCtrl+N" },
      { separator: true },
      { id: "hide", label: "Скрыть выполненные", checked: app.store.get("hideDone") === true },
    ],
  },
])

app.on("menu", ({ id }) => {
  if (id === "new") app.store.set("composing", true)
})
```

Меню строится нативно в глобальной строке меню macOS; Linux и Windows его пока
игнорируют. Повторный `setMenu` обновляет отметки `checked`. Пункт с `items`
становится подменю; выбор листа присылает событие `menu` с его `id`.

### Разрешения

`permissions` объявляет возможности ОС, которые доступны приложению. Если поля
**нет** — разрешено всё; если оно **есть** — только перечисленное, а любой
другой вызов возможности завершается ошибкой `permission denied`.

```json
{ "permissions": ["fs", "net", "dialog"] }
```

| Разрешение    | Что даёт                                    |
| ------------- | ------------------------------------------- |
| `fs`          | чтение/запись файлов, stat, rename, корзина |
| `net`         | `net.fetch`, `net.request`, `net.websocket` |
| `paths`       | стандартные каталоги приложения             |
| `shell`       | открытие URL в приложении по умолчанию      |
| `notify`      | системные уведомления                       |
| `dialog`      | системные файловые/сообщающие диалоги       |
| `screen`      | список мониторов                            |
| `theme`       | системная цветовая схема                    |
| `system`      | локаль/язык/часовой пояс                    |
| `storage`     | JSON-файл хранилища приложения              |
| `secure`      | системный keychain / хранилище секретов     |
| `tray`        | иконка и меню трея                          |
| `clipboard`   | системный буфер обмена (чтение/запись)      |
| `share`       | системный share sheet                       |
| `device`      | блокировка ориентации и keep-awake          |
| `permissions` | запросы runtime-разрешений ОС               |
| `media`       | воспроизведение медиа через хост            |

Управление окнами — ядро и не ограничивается. Пользовательские возможности,
зарегистрированные приложением, тоже не ограничиваются.

Запросы runtime-разрешений ОС не связаны с capabilities. Перечислите, что
приложение может запрашивать, в `osPermissions`, и запрашивайте в рантайме:

```ts
import { permissions } from "pulsar"

if (await permissions.request("camera")) startScanner()
const granted = await permissions.check("microphone")
```

Имена: `camera`, `microphone`, `location`, `notifications`, `storage`. На
Android они попадают в манифест, а `request` показывает системный диалог; на
десктопе оба вызова резолвятся в `true`.

## App API (бэкенд / TypeScript)

```ts
import {
  App,
  Store,
  WindowHandle,
  fs,
  net,
  paths,
  shell,
  storage,
  secureStorage,
  crypto,
  biometric,
  dialog,
  notify,
  screen,
  system,
  theme,
  tray,
  clipboard,
  device,
  media,
  permissions,
  share,
  callCapability,
  registerCapability,
} from "pulsar"
```

### App

| Член                                 | Описание                                                                      |
| ------------------------------------ | ----------------------------------------------------------------------------- |
| `new App(config?)`                   | Создать приложение. Конфиг берётся из `pulsar.json`; `config` переопределяет. |
| `app.store`                          | Реактивное состояние, общее для всех окон (см. `Store`).                      |
| `app.on(event, fn)`                  | Подписаться на событие из QML (`Pulsar.emit`), хоста или `app.send`.          |
| `app.window(label?)`                 | Получить `WindowHandle` (по умолчанию — первое окно).                         |
| `app.createWindow(config)`           | Создать окно в рантайме; возвращает `WindowHandle`.                           |
| `app.closeWindow(label?)`            | Закрыть окно (по умолчанию — первое).                                         |
| `app.send(event, payload?, target?)` | Отправить событие в UI (`target` — метка или `*`).                            |
| `app.windows`                        | Все открытые окна (стартовые плюс созданные).                                 |
| `app.config`                         | Конфиг первого окна.                                                          |
| `app.manifest`                       | Разобранный `pulsar.json` (или `null`).                                       |
| `app.quit()`                         | Завершить приложение.                                                         |
| `app.run()`                          | Заглушка-маркер; цикл событий принадлежит хосту.                              |

### Store

JSON-безопасная реактивная карта. Любое изменение отправляется в QML как
`Store.<key>`.

```ts
app.store.set("count", 0)
app.store.get("count") // unknown -> приведение типа
app.store.has("count")
app.store.delete("count")
app.store.keys()
app.store.set("items", [{ id: 1 }, { id: 2 }])
```

Разрешены только JSON-сериализуемые значения (объекты, массивы, строки,
конечные числа, булевы, `null`). Всё остальное бросает понятную ошибку;
вместо установки `undefined` используйте `delete`. Циклические ссылки
отклоняются.

Значения сравниваются по ссылке: запись той же ссылки ничего не делает, а равная
копия считается изменением. Рендер, прочитавший ключ, запускается заново при его
изменении, а остальные нет. Ключи, добавленные после открытия окна, доставляются как обычно; привязывайте
их напрямую (`Store.<key>`), чтобы QML отслеживал их.

### Окна

```ts
const panel = app.window("panel")

await panel.show()
await panel.hide()
await panel.close()
await panel.focus()
await panel.minimize()
await panel.maximize()
await panel.restore()
await panel.setTitle("Panel")
await panel.setSize(360, 260)
await panel.setPosition(100, 100)
await panel.setFullscreen(true)
await panel.setAlwaysOnTop(true)
await panel.destroy() // закрыть и освободить окно
```

На Android `setFullscreen(true)` прячет строку состояния и панель навигации (свайп от края показывает их на миг), `false` возвращает их; `show`, `hide`, `minimize`, `maximize`, `restore`, `close`, `focus` и `setTitle` действуют на главное окно.

Каждый метод возвращает `Promise<boolean>`. Окна из `pulsar.json` — лишь
стартовые; остальные можно создавать в рантайме:

```ts
const settings = app.createWindow({ label: "settings", ui: "ui/settings.qml", width: 420, height: 320 })
await settings.show()
```

### События жизненного цикла

Хост сообщает приложению об активности окон и трея:

```ts
app.on("window-close", (params) => console.log("closed", params.label))
app.on("window-state", (params) => console.log(params.label, params.state)) // normal|minimized|maximized|fullscreen
app.on("window-resize", (params) => console.log(params.label, params.width, params.height))
app.on("window-move", (params) => console.log(params.label, params.x, params.y))
app.on("window-focus", () => {})
app.on("window-blur", () => {})
app.on("window-all-closed", () => app.quit())
```

На Android приложение также получает события переднего плана и кнопки «назад»:

```ts
app.on("app-pause", (params) => saveDraft(params.state)) // "inactive" | "suspended"
app.on("app-resume", () => refresh())
app.on("app-stop", () => {}) // ушли в фон; Android может убить процесс
app.on("back-pressed", () => closeDialog()) // Back на Android или боковая кнопка мыши; без слушателя Android закрывает приложение, desktop игнорирует
```

`app-pause` со `state: "inactive"` приходит и на диалоги и шторку уведомлений,
поэтому сохраняйте состояние там (или на `app-stop`): Android может убить
процесс в фоне без дальнейших колбэков. Пока открыта экранная клавиатура,
первый back только прячет её. На desktop эти события не приходят.

### Экраны и роутер

`createRouter(app)` хранит стек экранов для приложений, которые рендерятся из
TypeScript. `push`/`pop` публикуют текущий маршрут в `Store` (по умолчанию под
ключом `route`), поэтому UI перерисовывается, а системная кнопка «назад»
снимает экран со стека:

```ts
import { createRouter } from "pulsar"

const router = createRouter(app)

router.push("settings", { tab: "general" })
router.replace("settings")
router.pop() // false в корне

app.window("main").render(() =>
  router.view({
    home: () => HomeScreen(),
    settings: (params) => SettingsScreen({ tab: params.tab as string }),
  }),
)
```

Методы `Router`: `current()`, `entries()`, `canGoBack()`, `depth()`,
`push(name, params?)`, `replace(name, params?)`, `pop()`,
`reset(name?, params?)`, `subscribe(fn)` и `view(screens)`. Back снимает
экран, а на пустом стеке закрывает приложение; `handleBack: false` отключает
это поведение. `storeKey` переименовывает ключ в `Store`, `initial` задаёт
первый маршрут (по умолчанию `"home"`).

### Аргументы запуска и deep links

Файлы и URL, которые ОС передаёт приложению (аргументы командной строки или
macOS-событие открытия файла), приходят событиями:

```ts
app.on("open-file", (params) => console.log("open", params.path))
app.on("open-url", (params) => console.log("deep link", params.url))
```

С `singleInstance: true` в `pulsar.json` работает только один экземпляр: второй
запуск передаёт свои аргументы работающему и выходит. Работающее приложение
получает событие `second-instance`, чтобы поднять окно:

```ts
app.on("second-instance", (params) => {
  app.window().focus()
  console.log("relaunched with", params.argv)
})
```

### Недавние документы

Сообщите ОС, какие файлы открыл пользователь: они появятся в системных
списках недавних (Jump List в Windows, список приложения в macOS,
`recently-used.xbel` в Linux):

```ts
app.addRecentDocument("/home/me/notes.md")
app.clearRecentDocuments()
```

Пути приводятся к абсолютным. Очистка опустошает список приложения (в Linux
сбрасывается общий `recently-used.xbel`).

### Ассоциации файлов

Объявите типы файлов, которые открывает приложение, в `pulsar.json`:

```json
"fileAssociations": [
  { "ext": "md", "mime": "text/markdown", "name": "Markdown document" }
]
```

Хост регистрирует их при запуске идемпотентно: в Linux пишет desktop-файл в
`$XDG_DATA_HOME/applications` и значение по умолчанию в
`$XDG_CONFIG_HOME/mimeapps.list` (поэтому там обязателен `mime`); в Windows
добавляет приложение в `OpenWithProgids` под `HKCU\Software\Classes`. В macOS
типы файлов принадлежат app bundle, поэтому single-file сборки это поле
игнорируют — для deep links используйте `protocols`.

### События из бэкенда в UI

`app.send(event, payload, target?)` отправляет разовое событие в UI (`target` —
метка окна или `*` для всех). `app.window(label).emit(...)` — в одно окно.
В QML подписка идёт через singleton `Pulsar`, а фильтр по окну — через
контекстное свойство `PulsarWindowLabel`:

```ts
app.send("update-ready", { version: "0.2.0" })
```

```qml
Connections {
    target: Pulsar
    function onAppEvent(event, payload, target) {
        if (target === "*" || target === PulsarWindowLabel)
            if (event === "update-ready") banner.text = "Update " + payload.version
    }
}
```

### Диалоги

Нативные, реализованы Qt-хостом.

```ts
import { dialog } from "pulsar"

const path = await dialog.openFile({ title: "Open", filter: "Images (*.png *.jpg);;All files (*)" })
if (path) app.store.set("picked", path)

const saveTo = await dialog.saveFile({ title: "Save as" })
await dialog.message({ title: "Pulsar", text: "Done!" })
```

### Трей

```ts
import { tray } from "pulsar"

await tray.setIcon((process.env.PULSAR_APP ?? ".") + "/assets/icon.png")
await tray.setTooltip("My App")
await tray.setMenu([{ label: "Show", event: "show" }, { separator: true }, { label: "Quit", event: "quit" }])

app.on("tray-menu", (data: { event?: string }) => {
  if (data.event === "show") app.window().show()
  if (data.event === "quit") app.quit()
})
```

Трей шлёт `tray-menu` (`{ event }`) при клике по пункту и `tray-activated`
(`{ reason }`) при активации иконки.

### Медиаплеер

`media` управляет одним плеером в нативном хосте с плейлистом на JS. На Android
он работает как foreground service с MediaSession и управлением с экрана
блокировки.

```ts
import { media } from "pulsar"

media.load([
  { source: "/path/first.mp3", title: "First", artist: "Demo" },
  { source: "https://example.com/second.mp3", title: "Second" },
])
media.play()

const unsubscribe = media.on((snapshot) => {
  app.store.set("player", snapshot)
})

media.seek(42) // секунды
media.setRate(1.25)
media.setVolume(0.8)
media.next()
```

В снимке есть `state` (`idle`, `loading`, `playing`, `paused`, `stopped`,
`ended` или `error`), `position`, `duration`, `rate`, `volume`, `index`,
`source`, `title`, `artist` и `playing`. Другие методы: `pause()`, `toggle()`,
`stop()`, `previous()`, `setMetadata(title, artist?)`, `state()` и
`playlist()`.

### Файловая система, пути, сеть, shell, хранилище

```ts
import { fs, paths, net, shell, storage } from "pulsar"

const text = await fs.readFile("notes.txt") // utf8 по умолчанию
await fs.writeFile("notes.txt", "hello")
await fs.appendFile("notes.txt", " world")
const entries = await fs.listDir(".")
const exists = await fs.exists("notes.txt")
const info = await fs.stat("notes.txt") // { size, isFile, isDirectory, mtimeMs, createdAtMs }

await fs.mkdir("data/sub", true)
await fs.rename("a.txt", "b.txt")
await fs.copy("b.txt", "copy.txt")
await fs.remove("copy.txt") // рекурсивно: fs.remove(path, true)
await fs.moveToTrash("b.txt")

const stop = fs.watch("notes.txt", (path) => console.log("changed", path))
stop() // отписка; счётчик наблюдателей ведётся по пути

await fs.open("report.pdf") // открыть приложением по умолчанию
await fs.exportTo("report.pdf", "report.pdf") // скопировать в Downloads

const bytes = await fs.readFile("logo.png", "base64") // бинарные данные как base64
await fs.writeFile("logo.png", bytes, "base64")

const dirs = await paths.get() // { data, config, cache, temp, home }

const res = await net.fetch("https://api.example.com/items") // { status, statusText, url, headers, text }
const created = await net.fetch("https://api.example.com/items", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ name: "demo" }),
})
const logo = await net.fetch("https://example.com/logo.png", { responseType: "binary" })
logo.bytes // Uint8Array

await shell.open("https://github.com/riclud/pulsar")

await storage.set("todos", [{ id: 1, text: "write docs" }])
const todos = await storage.get("todos")
await storage.remove("todos")
```

`net.fetch(url, options)` выполняется в нативном хосте, а не в JS-движке,
поэтому одинаково работает под Bun, Node, Hermes и QuickJS. Опции: `method`,
`headers`, `body` (строка или `Uint8Array`), `bodyFile` (путь, который хост передаёт
потоком), `timeoutMs` (время простоя), `redirect` (`follow` / `manual` / `error`),
`maxRedirects`, `responseType` (`text` / `binary` / `auto`), `maxBytes` (по умолчанию
64 МБ, `0` снимает лимит) и `tlsFingerprint`. `tlsFingerprint: true` (или профиль вроде `"chrome120"`)
зарезервирован под бэкенд с маскировкой; сборки без него отвечают
`ERR_FINGERPRINT_UNAVAILABLE`.

Для стриминга используйте `net.request(url, options)`: события `response`,
`data` (строка или `Uint8Array`), `end`, `error` и метод `abort()`:

```ts
const request = net.request("https://example.com/big.bin")
request.on("data", (chunk) => console.log(chunk))
request.on("end", () => console.log("done"))
request.on("error", (error) => console.error(error.code, error.message))
```

`net.websocket(url, options)` открывает соединение `ws://` или `wss://` в
нативном хосте. Опции: `headers`, `protocols` (сабпротоколы) и `timeoutMs`
(таймаут подключения, по умолчанию 30 с). Сообщения — строки или `Uint8Array`:

```ts
const socket = net.websocket("wss://example.com/ws", { protocols: ["chat"] })

socket.on("open", (info) => console.log("connected", info.protocol))
socket.on("message", (data) => console.log(typeof data === "string" ? data : data.byteLength))
socket.on("close", (info) => console.log(info.code, info.reason, info.wasClean))
socket.on("error", (error) => console.error(error.code, error.message))

socket.send("hello")
socket.send(new Uint8Array([1, 2, 3]))
socket.close(1000, "bye")
```

`net.download(url, path, options)` пишет ответ сразу на диск: `headers`,
`timeoutMs`, `resume` (продолжить частично скачанный файл Range-запросом, если
сервер разрешает), `onProgress(received, total)`, `signal` и `throwOnError`.
Возвращает `{ path, bytes, resumed, status, statusText, url, headers }`.

```ts
const controller = new AbortController()

const file = await net.download("https://example.com/big.zip", "big.zip", {
  resume: true,
  signal: controller.signal,
  onProgress: (received, total) => console.log(received, total),
})
```

`signal` — любой объект формы `AbortSignal` (`aborted`, `addEventListener("abort")`,
`removeEventListener`). Отмена останавливает запрос и отклоняет промис `NetError` вида
`"aborted"`; недокачанный файл удаляется, кроме случая `resume: true`: там он остаётся,
чтобы следующий вызов продолжил его. `throwOnError: true` отклоняет ответ со статусом 400
и выше, вместо того чтобы сохранить страницу с ошибкой. `throwOnError` есть и у
`net.fetch`, а у каждого ответа есть `ok`.

Неудачный запрос отклоняется `NetError`. Кроме `code` у него есть `kind` (`"timeout"`,
`"dns"`, `"tls"`, `"refused"`, `"http"`, `"aborted"`, `"redirect"`, `"too-large"`,
`"unsupported"` или `"network"`), `host`, `url`, `status` (для `"http"`) и `connected`:
`true`, если сервер ответил или дошло до TLS-рукопожатия, `false`, если соединения не
было (DNS, отказ), и `null`, если это неизвестно. Сообщение выглядит так:
`dns for api.example.com: Host api.example.com not found (no connection made)`; в нём
только хост, без пути и запроса.

`fs.watch(path, listener)` сообщает об изменениях файла или каталога и
возвращает функцию отписки; наблюдатели считаются по пути.

`fs.open(path)` отдаёт файл ОС. Видео открывается во встроенном полноэкранном
плеере: на Android всегда, на десктопе — если в установленном Qt есть
QtMultimedia (в бандлах toolchain он есть). Остальные файлы уходят приложению
по умолчанию на десктопе (`QDesktopServices`) или через `ACTION_VIEW` на
Android. `fs.exportTo(path, name?)` копирует файл из
песочницы приложения в папку Downloads; на Android открывается диалог
сохранения SAF и возвращается `true` после успешного копирования. Оба метода
возвращают `Promise<boolean>`. `dialog.toast(text)` показывает короткий тост:
нативный на Android и нарисованный внизу окна на десктопе.

Нативные диалоги — в `dialog`:

```ts
import { dialog } from "pulsar"

const one = await dialog.openFile({ title: "Открыть", filter: "Images (*.png *.jpg);;All files (*)" })
const many = await dialog.openFiles({ title: "Выбрать несколько" })
const dir = await dialog.openDirectory({ title: "Выбрать папку" })
const saveTo = await dialog.saveFile({ title: "Сохранить как" })
await dialog.message({ title: "Pulsar", text: "Готово!" })
await dialog.toast("Сохранено")
```

В Linux диалоги файлов и папок используют системный выбор через
xdg-desktop-portal (`org.freedesktop.portal.FileChooser`): в KDE, GNOME и др.
открывается родной диалог. Если портал недоступен (или платформа offscreen),
хост открывает Qt-диалог с боковой панелью: домашняя папка, типовые папки и все
смонтированные диски. `PULSAR_FILE_DIALOG=portal|qt` принудительно выбирает
вариант для отладки. Фильтры вида `Images (*.png *.jpg);;All files (*)`
передаются порталу как glob-фильтры.

### Буфер обмена, шеринг, устройство

```ts
import { clipboard, device, share } from "pulsar"

await clipboard.write("скопированный текст")
const text = await clipboard.read()

await share.text("Посмотри") // share sheet на Android, буфер обмена на десктопе
await share.url("https://github.com/riclud/pulsar")
await share.file("/path/to/photo.jpg", { mime: "image/jpeg" })

await device.setOrientation("landscape") // "auto" снимает блокировку; только Android
await device.setKeepAwake(true) // не гасить экран, пока приложение на переднем плане
```

`share.*` резолвится в `true`, когда контент передан ОС. Вызовы `device` имеют
эффект только на Android.

### Уведомления, экраны, тема, локаль

```ts
import { notify, screen, system, theme } from "pulsar"

const token = await notify.show({ title: "Pulsar", body: "Сборка завершена" })
app.on("notification-click", (data) => {
  if (data.token === token) app.window().focus()
})

await notify.show({
  title: "Задача",
  body: "Купить молоко",
  actions: [{ id: "snooze", title: "Отложить" }],
})
app.on("notification-action", (data) => {
  if (data.id === "snooze") app.store.set("snoozed", data.token)
})

const screens = await screen.list() // [{ name, x, y, width, height, workArea, scale, primary }]
const mainScreen = await screen.primary()

const { scheme } = await theme.current() // "light" | "dark"
app.on("theme-changed", (data) => console.log("теперь", data.scheme))

const { locale, language, timezone } = await system.locale()

const power = await system.power() // { known, source: "ac" | "battery" | "unknown", onBattery, percent? }
app.on("power-suspend", () => saveNow())
app.on("power-resume", () => refresh())
app.on("power-source", ({ onBattery }) => console.log(onBattery ? "battery" : "ac"))
```

Состояние и события питания берутся из logind и UPower на Linux (системный
D-Bus), с запасным чтением `/sys/class/power_supply`. На других платформах
`system.power()` возвращает `source: "unknown"`, а события не приходят.

`theme.set(options)` переопределяет палитру, свои цветовые токены, плотность,
шрифты и анимации в рантайме:

```ts
import { catppuccinTheme, defineTheme, theme } from "pulsar"

declare module "pulsar" {
  interface ThemeColors {
    brand: string
  }
}

const brand = defineTheme({ colors: { brand: "#ff5c8a" } })

await theme.set({
  palette: { primary: "#7c5cff", surface: "#16161a", text: "#f5f5f7" },
  colors: brand.colors, // теперь `color: "brand"` проверяется типами
  density: 0.9, // множитель отступов и радиусов
  fontScale: 1.1,
  fontFamily: "Inter",
  iconFamily: "Material Symbols Rounded",
  motion: { fast: 90, normal: 160, slow: 260 },
})

await theme.set(catppuccinTheme("latte")) // по умолчанию "frappe"
```

Ключи `palette`: `background`, `surface`, `surfaceVariant`, `primary`, `text`,
`textSecondary`, `border`, `layer3`, `layer4`, `radius` и `spacing`. Цвета
принимают именованные CSS-цвета, hex и строки `rgb()`/`hsl()`. Пресеты
Catppuccin экспортируются как `catppuccin.frappe`, `catppuccin.latte` и
`catppuccinTheme(flavor)`. UI-шрифт по умолчанию — встроенный Noto Sans (Paper Mono встроен для кода, задаётся через `family`); радиус скругления по умолчанию 12; иконки по
умолчанию используют Material Symbols Rounded, если шрифт установлен.

Кнопки в уведомлениях работают через freedesktop-демон уведомлений на Linux;
на macOS и Windows уведомление показывается без кнопок, и
`notification-action` не приходит. На Android канал создаётся один раз через
`notify.channel({ id, name, importance })`; текст, которым с приложением
поделились другие приложения, приходит событием `share` (`{ text?, url?,
files? }`).

Хранилище сохраняет JSON-безопасные значения в `storage.json` в каталоге
данных приложения. `paths` возвращает стандартные каталоги по ОС:

| ОС      | data/config                                    | cache                       |
| ------- | ---------------------------------------------- | --------------------------- |
| Linux   | `$XDG_DATA_HOME/<id>`, `$XDG_CONFIG_HOME/<id>` | `$XDG_CACHE_HOME/<id>`      |
| macOS   | `~/Library/Application Support/<id>`           | `~/Library/Caches/<id>`     |
| Windows | `%APPDATA%\<id>`                               | `%LOCALAPPDATA%\<id>\cache` |

### Секреты (системный keychain)

`secureStorage` хранит строки в системном хранилище секретов: Keychain в
macOS, DPAPI в Windows, libsecret (`secret-tool`) в Linux и Keystore в Android. Записи привязаны к
`id` приложения, поэтому приложения не видят чужие значения.

```ts
import { secureStorage } from "pulsar"

if (await secureStorage.available()) {
  await secureStorage.set("api-token", token)
  const saved = await secureStorage.get("api-token") // string | null
  await secureStorage.remove("api-token")
} else {
  // Linux без libsecret: используйте обычное JSON-хранилище.
}
```

`available()` возвращает `false`, если бэкенда нет (обычно Linux без
`secret-tool`). Значения — строки UTF-8; объекты сначала сериализуйте в JSON.
В Windows данные шифруются DPAPI для текущего пользователя; в macOS и Linux
доступ контролирует системный keychain.

`crypto` даёт нативные примитивы, которых нет в QuickJS: системный источник
случайных байтов и PBKDF2-HMAC-SHA256, который на чистом JS занял бы секунды.
Байты передаются строками base64, ключ считается вне UI-потока. Разрешение не нужно.

```ts
import { crypto } from "pulsar"

const salt = await crypto.randomBytes(16)
const key = await crypto.pbkdf2({ password, salt, iterations: 600_000 }) // base64 или null при неверных данных
```

Для шифрования используйте вместе с чистым JS-шифром, например `@noble/ciphers`.

`scanner.scan()` считывает QR-код камерой на Android и возвращает его текст или `null`,
если пользователь отменил сканирование или запретил камеру. Разрешение на камеру
запрашивается обычным способом, так что его можно дать только на время использования.
Добавьте `"scanner"` в `permissions`: тогда в APK войдут библиотеки камеры и распознавания
(около 3,5 МБ), а другие приложения не изменятся. На десктопе `scanner.available()`
возвращает `false`. `QrCode({ value, size })` рисует код, например для сканирования другим
устройством.

```ts
import { QrCode, scanner } from "pulsar"

const text = await scanner.scan({ title: "Отсканируйте код на компьютере", cancel: "Отмена" })

QrCode({ value: "https://pulsarjs.org", size: 220 })
```

`biometric` хранит секрет, который можно прочитать только отпечатком пальца или лицом
владельца. В Android значение шифруется ключом Keystore, который работает только сразу
после строгой биометрической проверки и аннулируется при добавлении нового отпечатка;
тогда `open` возвращает `null`, и приложению стоит попросить пароль. На десктопе пока
`available()` возвращает `false`. Добавьте `"biometric"` и в `permissions`, и в
`osPermissions` в `pulsar.json`.

```ts
import { biometric } from "pulsar"

if (await biometric.available()) {
  const saved = await biometric.seal("vault-key", key, { title: "Включить вход по отпечатку" })
  const value = await biometric.open("vault-key", { title: "Вход", cancel: "Ввести пароль" })
}
```

### Логирование

```ts
console.log("hello") // -> stderr, а также пробрасывается в QML
console.error("oops") // уровни: log, info, debug, warn, error
```

Логи приложения также отправляются в QML через сигнал `log`. Сообщения
`console.*` из QML пробрасываются обратно в приложение как событие `log`:

```ts
app.on("log", (params: { level: string; source: "qml" | "js"; message: string; file?: string; line?: number }) => {
  // source == "qml" для сообщений из интерфейса
})
```

## UI на TypeScript

Окно, объявленное **без `ui`**, рендерится из дерева на TypeScript.
`pulsar create my-app` создаёт ровно такое приложение — без единого QML-файла.
Компоненты — обычные функции, свойства — обычные объекты, события — web-имена:
`onClick`, `onInput`, `onToggle`, `onChange`, `onClose`.

```ts
import {
  App,
  component,
  Button,
  Card,
  Checkbox,
  Column,
  For,
  Header,
  IconButton,
  Input,
  Sheet,
  Row,
  Spacer,
  Text,
} from "pulsar"

interface Task {
  id: string
  text: string
  done: boolean
}

const app = new App()

app.store.set("tasks", [
  { id: "1", text: "Try the JS UI", done: true },
  { id: "2", text: "Write my first app", done: false },
] as Task[])

const tasks = (): Task[] => app.store.get("tasks") as Task[]

const TaskRow = component<{ key: string; task: Task }>(({ task }) =>
  Card(
    { padding: 12 },
    Row(
      { gap: 8, fillWidth: true },
      Checkbox({
        label: task.text,
        checked: task.done,
        onToggle: (done) =>
          app.store.set(
            "tasks",
            tasks().map((item) => (item.id === task.id ? { ...item, done } : item)),
          ),
      }),
      Spacer({ fillWidth: true }),
      IconButton({
        icon: "delete",
        onClick: () =>
          app.store.set(
            "tasks",
            tasks().filter((item) => item.id !== task.id),
          ),
      }),
    ),
  ),
)

app.window("main").render(() =>
  Column(
    { fill: true },
    Header({
      title: "My tasks",
      subtitle: `${tasks().filter((task) => !task.done).length} left`,
      actions: [IconButton({ icon: "add", onClick: () => app.store.set("editing", true) })],
    }),
    Text({ visible: tasks().length === 0, size: 16 }, "Nothing here yet"),
    For({
      each: tasks(),
      keyOf: (task) => task.id,
      spacing: 8,
      padding: 12,
      render: (task) => TaskRow({ key: task.id, task }),
    }),
    Sheet(
      {
        open: app.store.get("editing") === true,
        title: "New task",
        fullscreen: true,
        onClose: () => app.store.set("editing", false),
      },
      Input({ placeholder: "What needs doing?" }),
      Button({ expand: true }, "Add task"),
    ),
  ),
)

app.run()
```

`render` принимает дерево или функцию; функция вызывается заново при изменении
прочитанного ею значения, а хост обновляет существующие QML-объекты на месте, поэтому фокус,
скролл и ввод переживают перерисовку.

| Группа                | Компоненты                                                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Раскладка             | `Column`, `Row`, `Box`, `Scroll`, `Spacer`, `Divider`, `Container`, `Grid`, `VirtualList`, `Zoomable`                                                         |
| Контент               | `Text` (включая Markdown), `Image`, `Icon`, `Avatar`, `Badge`, `Chip`, `Progress`, `Spinner`, `Skeleton`, `EmptyState`                                        |
| Действия              | `Button`, `IconButton`, `Fab`                                                                                                                                 |
| Ввод                  | `Input`, `TextArea`, `SearchField`, `Checkbox`, `Switch`, `RadioGroup`, `Slider`, `RangeSlider`, `Select`, `Segmented`                                        |
| Навигация и структура | `For`, `Card`, `Header`, `Toolbar`, `NavigationRail`, `NavBar`, `Tabs`, `Pager`, `Modal` (`Sheet`, `BottomSheet`), `Popover`, `Snackbar`, `Menu`, `Accordion` |

- Значения читаются при рендере, а функции в свойствах `on*` — обработчики событий.
- `For({ each, keyOf, render })` строит прокручиваемый список и сохраняет строки по ключу.
- `For({ ..., memo: true })` сохраняет узел строки, пока её элемент тот же объект (и, если
  `render` читает индекс, тот же индекс), поэтому изменение одной строки длинного списка не
  пересобирает остальные. Задайте `keyOf` или поле `ID`/`id`, чтобы строки сохраняли личность.
  Хост получает патчи только изменённого: список с ключами, в который добавили, из которого
  убрали или переставили строки, шлёт операции insert, remove и move вместо всего списка.
- `Page`, `Scroll` и `For` верхнего уровня принимают `scrollKey`: при смене значения прокрутка
  возвращается наверх, для экрана, который переиспользуется под новое содержимое.
- `Image` с локальным файлом (`file://` или абсолютный путь; не SVG) декодируется один раз и
  хранится в памяти, поэтому плитки, ушедшие из `VirtualList` и вернувшиеся, появляются сразу,
  а не читаются с диска заново. Кэш держит 256 МБ декодированных пикселей, вытесняя давно не
  нужные, и замечает изменившийся файл. `PULSAR_IMAGE_CACHE_MB=<n>` задаёт размер, `0` выключает.
- `Text` по умолчанию переносится по словам; `wrap: false` оставляет одну строку, а один
  `elide` тоже оставляет одну строку (добавьте `maxLines`, чтобы сначала переносить). Шрифт
  интерфейса — встроенный Noto Sans, `fontFamily` темы его заменяет.
- В `pulsar dev` компонент, получивший неизвестный ему prop, один раз на тип и prop пишет
  предупреждение (например, `Badge` принимает `label` или `count`, а не `text`). В релизных
  сборках тихо.
- `Sheet` — оверлей внутри дерева, одинаково работает на десктопе и
  Android. Появляется и исчезает через opacity (`duration` в мс), не пропускает
  тапы из панели наружу и не закрывается тем же жестом, которым открыли.
  `dismissible: false` запрещает закрытие тапом по фону.
- `Icon` и `IconButton` принимают имена
  [Material Icons](https://fonts.google.com/icons): `add`, `delete`, `edit`,
  `check`, `arrow_back`, `close`.
- `Card`, `Box`, `Button`, `Fab`, `Menu` и `Popover` принимают `elevation`
  (уровень тени) и `shadowColor`. Тени рисуются через `MultiEffect` на всех
  платформах Qt. `Card` и `Box` ещё принимают `gradient: { from, to, direction }`,
  `borderColor`, `borderWidth` и `radius`.
- `SearchField` добавляет иконку поиска, кнопку очистки и необязательный
  `debounce` (мс) перед `onInput`. `onSubmit` срабатывает по Enter.
- `RadioGroup({ options, value, onChange })` ведёт исключающий выбор;
  `Radio` — одиночный переключатель.
- `RangeSlider({ min, max, from, to, onChange })` отдаёт обе ручки;
  `Slider` остаётся для одного значения.
- `Menu({ open, items, onSelect, onClose })` — плавающий оверлей: у `items`
  есть `icon`, `shortcut`, `disabled`, `separator` и `danger`. Esc и клик вне
  закрывают его. `Accordion(...)` с секциями `AccordionSection({ title, icon,
defaultOpen })` хранит состояние раскрытия локально и сообщает о переключении
  через `onChange`.
- `Toolbar(...)` — поверхность-строка для заголовка и действий. `Fab({ icon,
placement: "bottom-end" })` плавает над контентом; `placement: "inline"`
  оставляет его в раскладке.
- `EmptyState({ icon, title, text, action })` — стандартная заглушка пустого
  экрана.
- `NavBar({ items, value, onChange })` — нижняя навигация для узких экранов;
  `NavigationRail` остаётся боковым рельсом для широких. `Container({ maxWidth,
padding })` ограничивает ширину и центрирует контент на больших окнах.
- `Grid({ columns: "auto", minColumnWidth: 180 })` сам считает число колонок по
  доступной ширине вместо фиксированного.
- `Avatar({ src, name, size, status, badge })` показывает инициалы, если нет
  картинки; `Badge({ count | dot, label })` доступен и отдельно. Иконки,
  icon-кнопки и кнопки тоже принимают `badge` (число или `"dot"`).
- `Skeleton({ variant: "text" | "rect" | "circle", width, height })` — пульсирующая
  заглушка. `Spinner({ size, value })` вращается без `value` и показывает
  определённый прогресс для `0..1`.
- `TextArea` (или `Input({ multiline: true })`) — многострочное поле. У полей
  ввода также есть `password`, `keyboardType`, `autoFocus`, `maxLength`,
  `readOnly` и `onSubmitted`/`onFocus`/`onBlur`. `Text({ markdown: true })`
  рендерит Markdown; `selectable`, `elide`, `maxLines` и `align` управляют
  обычным текстом.
- `Tabs({ items, index })` — полоса вкладок со страницами; высота равна полосе
  плюс самой высокой странице, чтобы занять остаток `Column`, добавьте
  `fillHeight: true` (или `flex`). `Segmented` — компактная альтернатива. `Pager({ index, interactive })` листает дочерние элементы
  свайпом и сообщает `onPageChange`.
- `Sheet({ placement: "bottom" })` выезжает снизу; `handle: true` показывает
  ручку для перетаскивания. `Popover` привязывает плавающую панель к `x`/`y`;
  `Snackbar({ open, text, actionLabel })` — временная плашка с необязательным
  действием.
- Любой узел принимает `tooltip`, `a11yLabel` и `a11yHint`; у кнопок, карточек,
  картинок и чипов есть ещё `onLongPress`.
- `VirtualList({ items, rowHeight, render })` рисует ваши строки и держит только те, что
  рядом с видимой областью; см. [руководство по UI](guide-ui.ru.md#virtuallist).
- `VirtualList({ items })` виртуализирует длинные списки и поддерживает
  `selectable`, `reorderable`, `refreshable`, залипающие секции и свайп-действия;
  `Zoomable` добавляет pinch-zoom вокруг дочернего элемента: после увеличения он
  двигается одним пальцем, двойной тап увеличивает до `doubleTapScale` (по умолчанию 2)
  в точке касания и возвращает назад, `onZoom(scale)` сообщает установившийся масштаб (и
  момент, когда он покидает `minScale` или возвращается к нему), `onTap()` — одиночный
  тап. Свайп `drag` у родителя свободен, пока масштаб равен `minScale`.
- Адаптив строится на `createBreakpoints(app)`: `const bp = createBreakpoints(app)`,
  затем `bp.current()` / `bp.atLeast("medium")` и выбор `NavigationRail` или
  `NavBar`. У `NavigationRail` есть `padding` для внешнего отступа. Состояние
  публикуется в `Store.breakpoint`, а размер окна (включая поворот и split
  screen на Android) приходит событием `window-resize`.
- `neon` работает на любом компоненте: `Card({ neon: { color: "cyan",
intensity: 1.2 } })` или `Text({ neon: true })`. Компонент оборачивается в
  слой с цветным свечением (`MultiEffect`): `color` (по умолчанию цвет темы),
  `intensity`, `glow` (сила), `padding` (место под ореол) и `effects`
  (`false` — обычный контур вместо свечения). Контент остаётся резким.
  Без GPU (software rendering) свечение автоматически заменяется контуром.
- `Qml({ source: "ui/widget.qml", props, onEvent })` встраивает QML-компонент
  приложения в JS-дерево. `props` применяются при загрузке и при каждом рендере.
  Чтобы получать `onEvent`, объявите в элементе `property var pulsarEmit` и вызывайте
  `pulsarEmit(name, value)`; элемент, который ничего не отправляет, может обойтись без
  него. При удалении узла или смене `source` хост останавливает все `MediaPlayer` и
  `Video` внутри элемента и очищает их `source` до удаления элемента.
- `createScrollController()` двигает прокрутку из кода. Передайте его как `controller` в
  `Scroll`, `Page` или `List` верхнего уровня и вызывайте `controller.scrollTo(position,
{ animated })` (пиксели от верха), `controller.scrollToStart()` или
  `controller.scrollToEnd({ animated })`. Работает и для прокруток самого рендерера, и для
  тех, что рисует QML (например, с `onScroll`), и останавливает текущий fling.
  `scrollToEnd` дожидается строк, добавленных в том же обновлении. Один контроллер
  обслуживает одну прокрутку.
- `onContextMenu({ x, y })` на любом узле срабатывает при правом клике (десктоп) или
  долгом нажатии (сенсорные экраны), позиция в координатах окна. Приложение показывает
  там существующий `Menu`: храните `{ x, y }` в состоянии и передайте в `Menu` `open`,
  `x`, `y`, `items`, `onSelect` и `onClose`.
- `onDropFiles(files, { x, y })` на любом узле срабатывает, когда на него перетаскивают
  файлы из файлового менеджера (десктоп): `files` — абсолютные пути. Перестановка строк
  перетаскиванием есть у `VirtualList` (`reorderable`, `onReorder`); для строк `For` её
  пока нет.
- `shortcuts.register(keys, handler, { window, repeat })` добавляет горячую клавишу уровня
  окна на десктопе и возвращает функцию, которая её убирает. Клавиши пишутся как
  `Ctrl+K`, `Ctrl+Shift+P`, `Alt+Left`, `F5` или `Escape` (`Mod` и `Cmd` означают Ctrl,
  который Qt на macOS отображает на Command). Работает, где бы ни был фокус. Сочетание
  без Ctrl, Alt и Meta (буква, Delete, Enter) пропускается, пока фокус в текстовом поле,
  чтобы не отнимать ввод; функциональные клавиши и Escape работают всегда. `window`
  ограничивает сочетание одним окном по метке, а удержание срабатывает один раз, если не
  задан `repeat`. Последовательности из нескольких нажатий (`Ctrl+K Ctrl+S`) не
  поддерживаются.
- `Video({ source, muted, loop, autoplay, paused, fillMode, volume, position, onProgress, onEnded, onError })`
  проигрывает видеофайл (путь в папке приложения или URL) как узел, на десктопе и на
  Android, QML не нужен. `autoplay` запускает видео после загрузки; `paused: true`
  удерживает его, `paused: false` запускает, а закончившееся видео играет снова, когда
  `paused` становится false. `position` (миллисекунды) перематывает: плеер прыгает туда
  при каждом изменении значения, а значение, заданное до чтения файла, ждёт его.
  `onProgress({ position, duration })` сообщает позицию несколько раз в секунду во время
  воспроизведения, сразу после перемотки и когда стала известна длина (`duration` до этого
  0), так что полосе перемотки не нужен свой таймер и возвращать `position` не нужно.
  `fillMode`: `contain` (по умолчанию), `cover` или `stretch`.
  Задайте `width` и `height` или `fillWidth` с высотой. Плеер останавливается и
  освобождается, когда узел уходит из дерева, при любом пути: удаление, смена ключа,
  закрытый экран. Нужен QtMultimedia: в десктопных сборках с ним он есть, а на Android
  приложение получает бэкенд FFmpeg, потому что использует `Video` (см. «Видео на Android»).
- `Video({ source, muted, loop, autoplay, paused, fillMode, volume, position, onProgress, onEnded, onError })`
  проигрывает видеофайл (путь в папке приложения или URL) как узел, на десктопе и на
  Android, QML не нужен. `autoplay` запускает видео после загрузки; `paused: true`
  удерживает его, `paused: false` запускает, а закончившееся видео играет снова, когда
  `paused` становится false. `position` (миллисекунды) перематывает: плеер прыгает туда
  при каждом изменении значения, а значение, заданное до чтения файла, ждёт его.
  `onProgress({ position, duration })` сообщает позицию несколько раз в секунду во время
  воспроизведения, сразу после перемотки и когда стала известна длина (`duration` до этого
  0), так что полосе перемотки не нужен свой таймер и возвращать `position` не нужно.
  `fillMode`: `contain` (по умолчанию), `cover` или `stretch`.
  Задайте `width` и `height` или `fillWidth` с высотой. Плеер останавливается и
  освобождается, когда узел уходит из дерева, при любом пути: удаление, смена ключа,
  закрытый экран. Нужен QtMultimedia: в десктопных сборках с ним он есть, а на Android
  приложение получает бэкенд FFmpeg, потому что использует `Video` (см. «Видео на Android»).
- `onVisible(visible)`, `onEnterViewport()` и `onLeaveViewport()` сообщают, что узел
  появился в видимой области или ушёл из неё: внутри прокрутки он измеряется относительно
  неё, иначе относительно окна. Подходят, чтобы загрузить картинку, запустить видео или
  отметить сообщение прочитанным. Рендерер проверяет раз в кадр, пока что-то движется, и
  только узлы, которые просят (5000 отслеживаемых строк — около 2 мс на проверку), поэтому
  в длинном списке можно следить за каждой строкой. Достаточно, чтобы узел был виден
  частично. Работают на всех узлах рендерера и на QML-узлах, но не на узлах внутри
  QML-узла (например, в `Sheet`).
- `component()` перерисовывается, только когда изменился прочитанный им сигнал, ключ
  store или свойство. См. [руководство по компонентам](guide-components.ru.md).
- `justify`, `alignItems`, `flex`, `paddingX`, `paddingY`, отступы по сторонам,
  минимальные и максимальные размеры, `clip`, `zIndex` и `absolute` (только внутри `Stack`) работают для
  любого узла; `Row`, `Column`, `Wrap` и `Stack` принимают свойства оформления `Box`.
  См. [руководство для веб-разработчиков](guide-web.ru.md).
- `Wave`, `Lightning` и `Aurora` — готовые эффекты на видеокарте, а `Shader({ source })`
  запускает ваш файл `.frag` с функциями `wave`, `noise`, `glow` и другими.
- `blur`, `glass`, `rotation` и `spinSpeed` работают на любом узле.
- `Orbit` и `Arrange` двигают настоящие узлы в рендерере, поэтому кольца и карусели
  сохраняют клики и текст, а через мост ничего не идёт.
- `Canvas({ draw, params, animated })` рисует произвольную графику в рендерере. См.
  [руководство по UI](guide-ui.ru.md).
- `hover`, `pressed` и `disabled` меняют вид узла, а `enter`, `exit`, `transition` и
  `drag` анимируются в рендерере.
- `KeepAlive({ active }, () => Screen({}))` строит экран при первом показе и сохраняет
  его, пока он скрыт, приостанавливая отрисовку. См.
  [руководство по компонентам](guide-components.ru.md).
- Экраны можно писать в `.tsx` с `jsxImportSource: "pulsar"`. См.
  [руководство для веб-разработчиков](guide-web.ru.md).
- Скролл на всех платформах идёт по кривой инерции Android; `Page` и `Scroll`
  принимают `flick` и `overscroll` (растяжение у нижнего края).
- Раскладка со свободным местом держит детей в начале, а у окна нет своего отступа.
- QML-окна работают как раньше — можно смешивать.

## QML API (escape hatch)

QML не обязателен. Продвинутые пользователи могут указать
`"ui": "ui/main.qml"` и использовать полный QML API ниже; `Store` и
capabilities те же.

```qml
import Pulsar 1.0   // синглтоны Pulsar и Store
```

```qml
import Pulsar 1.0   // синглтоны Pulsar и Store
```

### `Pulsar`

| Метод                                                                                                          | Описание                                                                                                    |
| -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `Pulsar.emit(name, params)`                                                                                    | Послать событие в приложение (`app.on(name, ...)`).                                                         |
| `Pulsar.call(name, params)`                                                                                    | Вызвать событие/capability; возвращает Promise (напр. `Pulsar.call("fs.exists", { path: "." }).then(...)`). |
| `Pulsar.openFile(title, filter, dir)`                                                                          | Нативный диалог открытия; возвращает путь (синхронно).                                                      |
| `Pulsar.saveFile(title, filter, dir)`                                                                          | Нативный диалог сохранения; возвращает путь.                                                                |
| `Pulsar.message(title, text)`                                                                                  | Нативное окно сообщения.                                                                                    |
| `Pulsar.clipboardText()` / `Pulsar.clipboardWrite(text)`                                                       | Буфер обмена.                                                                                               |
| `Pulsar.trayAvailable()`                                                                                       | Доступен ли системный трей.                                                                                 |
| `Pulsar.setTrayIcon(path)` / `Pulsar.setTrayTooltip(text)` / `Pulsar.setTrayMenu(items)` / `Pulsar.hideTray()` | Управление треем.                                                                                           |
| `Pulsar.diagnostics()`                                                                                         | Отладочная строка.                                                                                          |
| `Pulsar.restart()`                                                                                             | Перезапустить бэкенд (dev).                                                                                 |

Сигналы: `log(level, message, source)`, `appEvent(event, payload, target)` и
`colorSchemeChanged` — подписка через `Connections`. Каждое окно также получает
контекстное свойство `PulsarWindowLabel` со своей меткой. Свойство
`Pulsar.colorScheme` равно `"light"`/`"dark"`.

### `Store`

`Store.<key>` реактивно отражает каждое значение `app.store`:

```qml
Label { text: "Count: " + (Store.count ?? 0) }
Grid { model: Store.photos; delegate: Image { required property var modelData; source: modelData.url } }
```

### Несколько окон

```ts
// main.ts
app.on("togglePanel", async () => {
  const open = app.store.get("panelOpen") as boolean
  const panel = app.window("panel")
  await (open ? panel.hide() : panel.show())
  app.store.set("panelOpen", !open)
})
```

```qml
// panel.qml
Button {
    text: "Close me"
    onClicked: Pulsar.call("window", { label: "panel", action: "close" })
}
```

## Шаблоны

`pulsar create <name> --template <t>`:

- **`default`** — UI на TypeScript: функциональные компоненты, биндинги, список
  с ключами, модалка добавления и пустое состояние. Без QML-файлов.
- **`js`** — алиас для `default`.
- **`qml`** — классическое QML-окно; для тех, кому нужен чистый QML (продвинутый
  вариант).
- **`windows`** — два окна с общим `Store`, управление через
  `app.window(label)`, события жизненного цикла, иконка трея и нативные диалоги
  (QML).
- **`tray`** — окно плюс меню в системном трее (QML).

Полные приложения см. в [`examples/hello`](../examples/hello) и
[`examples/windows`](../examples/windows).

## Сборка из исходников

Требования: Bun, CMake (≥ 3.21), компилятор C++20 и dev-файлы Qt 6.9+,
включая модуль WebSockets.

```sh
# Debian/Ubuntu
sudo apt install g++ cmake qt6-base-dev qt6-base-dev-tools qt6-declarative-dev \
  qt6-websockets-dev qml6-module-qtquick qml6-module-qtquick-controls

# Fedora
sudo dnf install gcc-c++ cmake qt6-qtbase-devel qt6-declarative-devel qt6-qtwebsockets-devel

# Arch
sudo pacman -S base-devel cmake qt6-base qt6-declarative qt6-websockets qt6-quickcontrols2

# macOS
brew install cmake qt

# Windows: поставьте Qt 6.9 через онлайн-установщик и передайте -DCMAKE_PREFIX_PATH=<qt>/lib/cmake
```

Затем:

```sh
bun install
cmake -S . -B build && cmake --build build
```

Сборка создаёт:

- `build/bin/qml-host` — Qt-хост (рендерит QML, нативные диалоги/трей);
- `build/bin/bridge` — супервизор процессов на C++ для рантайма;
- `build/bin/launcher` — лончер без Qt для однофайловых приложений.

CLI берёт исходники из каталога, откуда запущен. Если в `PATH` стоит
установленный `pulsar`, укажи `PULSAR_SOURCE` на чекаут, чтобы собирать
приложения — включая Android APK — с хостом и SDK из этого чекаута:

```sh
PULSAR_SOURCE=/path/to/pulsar pulsar build --target android
```

`pulsar build` печатает строку в начале и в конце каждого этапа (сборка бандла, сбор Qt,
конфигурация, компиляция, упаковка). Вывод самих инструментов скрыт; если этап упал,
показываются его последние строки. Флаг `--verbose` (или `PULSAR_VERBOSE=1`) выводит всё.
`pulsar help` перечисляет переменные окружения, которые читает CLI.

Qt ищется через CMake `find_package(Qt6)`, поэтому при нестандартном пути
передай `-DCMAKE_PREFIX_PATH=<qt>`. `PULSAR_QMAKE` по-прежнему задаёт `qmake`
для упаковки (`pulsar build` встраивает Qt).

Релизы собираются CI-матрицей (`.github/workflows/release.yml`) на Linux, macOS
и Windows, с платформенной упаковкой Qt (`ldd` в Linux, `otool` + копирование
фреймворков в macOS, `windeployqt` в Windows).

### Память и параллельные сборки

Каждой задаче компиляции C++ нужно около 1,5 ГБ памяти. Сборка Android, сборки через
`bun run build` и тестовый раннер выбирают число задач по ядрам и свободной памяти: не больше
одной задачи на 1,5 ГБ. `PULSAR_BUILD_JOBS=n` задаёт число вручную. Тестовый раннер запускает
не больше одной параллельной задачи на 2,5 ГБ свободной памяти (и половину ядер);
`PULSAR_TEST_JOBS=n` переопределяет это.

Машина с малым объёмом памяти и без swap при тяжёлой параллельной сборке может не просто
замедлиться, а зависнуть. Включите swap (хватит zram) или уменьшите число задач.

### Раскладка одного файла

`pulsar build` дописывает payload к `launcher`:

```
[ launcher ][ контейнер payload, каждый файл сжат zstd ][ смещение payload + магия ]
             ├─ bin/qml-host, bin/qt.conf
             ├─ runtime.js               (бандл QuickJS: рантайм + приложение + SDK)
             │  или bin/bridge + runtime (Bun standalone, если приложению нужен Bun)
             ├─ app/…                     (QML, ассеты, манифест)
             └─ lib/Qt/…                  (встроенный Qt, Linux/macOS)
                                          или DLL Qt рядом с хостом в Windows
```

При запуске лончер распаковывает payload в кэш пользователя и делает `exec`
хоста, который грузит собственный Qt — из `lib/Qt` по RPATH в Linux/macOS либо
из DLL рядом с exe в Windows — никогда из системы. Используйте `--slim`, чтобы
не класть Qt и опираться на системную установку.

`pulsar build` переиспользует Qt из установленного toolchain; если у хоста
нет встроенного Qt (dev-сборки), берётся Qt из `qmake`. Переменная
`PULSAR_QT_ROOT` указывает на конкретное дерево Qt.

## Паритет платформ

Одно и то же дерево должно выглядеть одинаково на десктопе и Android, поэтому рендерер фиксирует то, что влияет на раскладку:

- иконки всегда берутся из встроенного шрифта Material Icons; `theme.iconFamily` переопределяет это осознанно;
- стиль Qt Quick Controls везде `Basic`; `PULSAR_CONTROLS_STYLE` переопределяет его для экспериментов;
- хост не подменяет шрифты: UI-шрифт нужно встраивать;
- десктоп лучше собирать на той же версии Qt, что и Android-бандл (6.9.x), если важна попиксельная точность;
- host, SDK и приложение должны быть из одной ревизии (`PULSAR_SOURCE`), иначе артефакты расходятся.

`pulsar dev` предупреждает о расхождении версий toolchain и CLI, `pulsar doctor` показывает host и Qt. Ошибки рантайма и QML дописываются в `crash.log` в каталоге данных приложения.

## Подпись релиза

`pulsar build --target android` по умолчанию подписывает `dist/<name>.apk` отладочным ключом. Добавь `--aab`, чтобы также собрать и подписать `dist/<name>.aab` для Play Store. Для релизного ключа задай `PULSAR_ANDROID_KEYSTORE`, `PULSAR_ANDROID_KEYSTORE_PASS`, `PULSAR_ANDROID_KEY_ALIAS` и при необходимости `PULSAR_ANDROID_KEY_PASS`. Перед сборкой подними `version` в `pulsar.json`.

Переменная `PULSAR_CRASH_URL` включает отправку JSON-отчёта (`app`, `platform`, `qt`, `error`) на указанный HTTP-эндпоинт при ошибке приложения или рантайма; без неё отчёты остаются в локальном `crash.log`.

## Протокол

Хост и рантайм обмениваются фреймами по stdio: JSON-RPC в control-канале и
бинарный data-канал для крупных payload'ов. Рантайм объявляет себя
handshake-сообщением `__hello` (версия протокола, рантайм, capabilities) и
работает через абстракцию `Transport`. См. [`protocol.md`](protocol.md).

## Структура репозитория

```
cli/        CLI (create/install/update/doctor), шаблоны проектов, сборка Android
core/       рантайм + SDK
  caps/     встроенные capabilities (fs, net, paths, shell, storage)
  runtime/  рантайм Bun, который общается с хостом
  sdk/      пакет `pulsar`, который импортируют приложения
host/       хост на C++/Qt: QML-движок, диалоги, трей, управление окнами
  qml/      QML-модуль Pulsar и view для UI, собранного из JS
bridge/     супервизор на C++ (запускает Bun, сообщает о падениях, проксирует stdio)
launcher/   лончер на C++ без Qt для однофайловых приложений
examples/   примеры приложений
tests/      фикстуры для smoke-теста
scripts/    хелперы сборки, smoke, форматирования, релиза и упаковки Qt для Android
install.sh, install.ps1   bootstrap-установщики
```

## Тестирование

```sh
bun run test:changed   # только наборы, которые затрагивают изменённые файлы (--dry-run покажет их)
bun run test           # один раз собирает, затем параллельно гоняет все наборы и печатает итог
bun run typecheck
bun run lint
bun run fmt:check
```

`bun run test` запускает unit, portable, embedded, embedded-qml, regressions, error-overlay и
smoke. `PULSAR_TEST_JOBS=n` задаёт параллелизм (по умолчанию половина ядер и не больше одной
задачи на 2,5 ГБ свободной памяти); `PULSAR_TEST_JOBS=1` гоняет всё строго последовательно,
так отличают настоящий сбой от вызванного нагрузкой. `bun scripts/test.ts regressions smoke`
запускает выбранные наборы, `bun scripts/embedded-regressions.ts <сценарий>` — один сценарий.
Хосты работают без экрана: `QT_QPA_PLATFORM=offscreen QT_QUICK_BACKEND=software`.

## Как рисуется окно

Дерево, собранное в JS, рисует C++-рендерер (`host/native_renderer.cpp`), единственный путь для
деревьев на всех хостах. Он напрямую создаёт и обновляет элементы Qt Quick для `Column`, `Row`,
`Scroll`, `For`, `Box`, `Card`, `Stack`, `Spacer`, `Text`, `Icon`, `Button`, `IconButton`,
`Checkbox`, `Switch`, `Chip`, `Divider`, `Progress`, `Spinner`, `Badge`, `Avatar`, `Input`,
`TextArea` и `Image` (`src` и `fillMode`), с отступами, flex, выравниванием и правками дочерних
узлов по ключам. Нативные узлы также понимают props `a11y*`, стили `hover`/`pressed`/`disabled`
(цвет, `scale`, `opacity`) с их `transition`, анимации `enter`/`exit` (`opacity`, `x`, `y`,
`scale`) и `elevation: 0`, так что обычная строка списка рисуется нативно целиком. Узел с prop
или событием, которых C++ не знает (например `tooltip`, `badge`, `drag`, `elevation` больше 0,
тень, градиент или размытие, или `Image` с событиями нажатия), и типы вроде `Wrap` рисует QML
(`PulsarView.qml`) как «остров» внутри нативного дерева, поэтому результат не зависит от того,
каким путём нарисован узел.

Большое обновление не блокирует окно: когда обновление уже создало около 300 узлов за 8 мс,
остальное содержимое внутри прокрутки достраивается порциями по 8 мс между кадрами, по порядку
документа, а последующие патчи к ещё не построенным строкам применяются при их постройке.
`PULSAR_SLICE_MS` (отрицательное значение выключает порции) и `PULSAR_SLICE_NODES` меняют пороги.

Скрипт приложения работает в своём потоке (QuickJS). `PULSAR_DEBUG=1` пишет в лог каждое
обновление: сторону JS как `[pulsar] ui … build= serialize= handlers= diff= send=`, сторону GUI
как `PulsarView patch … qml=N pending=N <мс>`, где `qml` — число узлов-островов, а `pending` —
узлы, ждущие своей порции. `pulsar perf` записывает ровность кадров при заданном вводе.

## Лицензия

MIT — см. [`LICENSE`](../LICENSE). Pulsar динамически линкует Qt (LGPL-3.0);
см. [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md). Приложения,
собранные с `--slim`, требуют собственной установки Qt у пользователя.
