---
name: briefing
description: 나나의 데일리 브리핑 실행. 메일에서 일정 추출 → 노션 캘린더 등록 → 오늘 일정별 날씨 확인 → 노션 '데일리 브리핑' DB 기록 → 사용자 보고. 사용자가 /briefing 을 입력하면 실행한다.
---

# /briefing — 오늘의 날씨 및 일정 브리핑

`ai_agent/workspace/01_Daily_Briefing/skill/daily_briefing.md`를 기본 지침으로 따른다.

## 실행 전 확인
1. 아래 지침을 먼저 읽는다.
   - `ai_agent/workspace/01_Daily_Briefing/skill/daily_briefing.md` (전체 절차·양식)
   - `ai_agent/workspace/01_Daily_Briefing/skill/skill_email.md` (메일 수집·요약)
   - `ai_agent/workspace/01_Daily_Briefing/skill/Calendar_Manager.md` (일정 등록)
   - `ai_agent/workspace/01_Daily_Briefing/skill/weather_check.md` (일정별 날씨)
2. 연동 정보는 `ai_agent/config/`의 env 파일에서 내부적으로만 읽는다. 값은 절대 출력하지 않는다.
   - 메일: `email.env` / 일정: `calender.env` / 날씨: `weather.env` / 브리핑 기록: `briefing.env`

## 실행 순서
daily_briefing.md 5장 Workflow 1~7단계를 그대로 따른다.

## 승인 및 중단 규칙
- 노션 캘린더에 새 일정을 등록하기 전, 추출한 일정 목록을 사용자에게 보여주고 승인을 받는다 (README 2-2).
- 기존 일정·기록은 수정하거나 삭제하지 않는다.
- 메일·노션·날씨 중 하나라도 오류가 나면 추측해서 브리핑하지 않는다. 어느 단계에서 실패했는지 보고하고 멈춘다.
- 같은 날짜의 브리핑이 노션에 이미 있으면 덮어쓰지 않고 사용자에게 확인한다.
