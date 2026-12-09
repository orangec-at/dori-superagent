# 문서 탭의 OpenUI 블록 (봇용)

도리 문서(md)에 ```` ```openui ```` 펜스를 넣으면 보드 문서 탭이 그 블록을 표·차트·탭·슬라이더로 그린다. 블록마다 네트워크가
막힌 샌드박스 frame 하나(`/docs/oui/<id>/<n>`)에서 보드가 둔 `@openuidev/browser-bundle` 0.2.4(OpenUI Lang 1.0)로 그린다.
그리지 못한 블록은 원문 그대로 보이고 "그리지 못했어요 (OpenUI)" 라고 붙는다. 문법은 이 판 번들 안의 시스템 프롬프트에서 뽑았다.
판을 올리면 이 문서도 같이 고친다(assets/board/vendor/README.md).

## 문법

- 한 줄에 `이름 = 식` 하나. **첫 줄은 `root = Card([...])`** 다. `Stack` 은 이 판에 없다(쓰면 블록 전체가 원문으로 남는다).
- 인자는 위치로만 준다(`이름: 값` 꼴 없음). 뒤쪽 선택 인자는 빼도 된다. 정의 전에 이름을 먼저 써도 된다.
- 정의한 이름은 어딘가에서 꼭 쓰여야 한다. 안 쓰인 줄은 소리 없이 빠진다.
- 값: `"글"`(큰따옴표), 숫자, `true`/`false`, `null`, `[...]`, `{...}`. 식: `+ - * / %`, `"글" + 값`, `a[0]`, `x.y`,
  `== != > < >= <=`, `&& || !`, `조건 ? 가 : 나`, 괄호.
- `$이름` 은 상태 값이다(`$n = 3` 으로 기본값). 입력 부품의 마지막 인자에 묶으면 바뀔 때마다 그 값을 쓰는 곳이 다시 계산된다.
- 내장 함수: `@Sum @Avg @Min @Max @Round(값, 자리) @Count @Filter(목록, "필드", "==", 값) @Sort @Each`.

## 쓰는 부품

| 부품 | 꼴 |
|---|---|
| Card | `Card([자식...], variant?, direction?, gap?, align?, justify?, wrap?)` — variant `"card"`·`"sunk"`·`"clear"`, direction `"row"`·`"column"`, gap `"none"`~`"2xl"`. 줄 배치는 Card 를 겹쳐서 |
| TextContent | `TextContent("글", size?)` — size `"small"`·`"default"`·`"large"`·`"small-heavy"`·`"large-heavy"`, 마크다운 됨 |
| Table + Col | `Table([Col("머리", [값...]), ...])` — 열마다 자기 배열 |
| BarChart / LineChart + Series | `BarChart(["가", "나"], [Series("이름", [1, 2]), ...], "grouped"\|"stacked"?)`, `LineChart(라벨, [Series...], "linear"\|"natural"\|"step"?)` |
| PieChart | `PieChart(["가", "나"], [60, 40], "pie"\|"donut"?)` |
| Tabs + TabItem | `Tabs([TabItem("id", "탭 이름", [자식...]), ...])` |
| Slider | `Slider("이름", "continuous"\|"discrete", 최소, 최대, 간격, [기본값], "라벨"?, null, $값)` — **값은 배열**이라 `$값[0]` 으로 읽는다 |
| Select + SelectItem | `Select("이름", [SelectItem("v", "보이는 글"), ...], "안내"?, null, $값)` |
| Button + @Set / @Reset | `Button("8시간", @Set($h, [8]))`, `Button("처음대로", @Reset($h))` — 페이지 안 상태만 바꾼다 |

## 쓰지 않는 것

- `Image`·`ImageBlock`·`ImageGallery`: 바깥 그림은 frame CSP(`img-src data:`)에 막혀 깨진다.
- `@OpenUrl`, `@ToAssistant`, 액션 없는 `Button`(라벨을 assistant 에 보냄), `Query`, `Mutation`, `@Run`, `Form` 제출:
  받을 곳이 없거나(샌드박스·네트워크 0) 보드 쓰기 API 를 여는 일이라 아무것도 하지 않는다.
- 입력한 값은 새로 고치면 사라진다. 문서 탭에서는 "페이지 안에서 다시 계산되는 표·차트·계산기" 까지만 쓴다.

## 예

```openui
root = Card([title, tbl, chart, ctl, total])
title = TextContent("팀별 주간 처리량", "large-heavy")
labels = ["도리", "연도", "엔도"]
done = [12, 8, 5]
tbl = Table([Col("팀", labels), Col("처리(건)", done)])
chart = BarChart(labels, [Series("처리", done)])
$hours = [8]
ctl = Slider("hours", "discrete", 1, 12, 1, [8], "하루 작업 시간", null, $hours)
total = TextContent("하루 " + $hours[0] + "시간이면 주간 예상 " + @Round(@Sum(done) * $hours[0] / 8, 1) + "건")
```
