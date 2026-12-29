"""학습 기록을 읽어 진행도를 퍼센트로 보여 준다.

실행: .venv\\Scripts\\python progress.py out_b          한 번 보여 주고 끝낸다
      .venv\\Scripts\\python progress.py out_b --watch  끝날 때까지 5초마다 새로 보여 준다
"""
import re, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent


def show(folder):
    log = HERE / folder / "train_log.txt"
    if not log.exists():
        print(f"{folder}: 기록이 아직 없습니다."); return False
    text = log.read_text(encoding="utf-8", errors="replace")
    steps = re.findall(r"걸음 (\d+)/(\d+)\s+손실 ([\d.]+)\s+(\d+)초", text)
    tests = re.findall(r"시험\(만든 줄[^)]*\): 줄 ([\d.]+) 글자 ([\d.]+)", text)
    done = "끝. 가장 좋은 값" in text
    if not steps:
        print(f"{folder}: 준비하는 중입니다."); return done
    now, total, loss, sec = int(steps[-1][0]), int(steps[-1][1]), steps[-1][2], int(steps[-1][3])
    pct = 100 if done else now * 100 // total
    left = 0 if done else int(sec / now * (total - now))
    bar = "#" * (pct // 4) + "-" * (25 - pct // 4)
    line = f"{folder}: [{bar}] {pct:3d}%  걸음 {now}/{total}  손실 {loss}  지난 시간 {sec // 60}분 {sec % 60}초  남은 시간 약 {left // 60}분 {left % 60}초"
    if tests:
        line += f"  최근 시험 줄 {tests[-1][0]} 글자 {tests[-1][1]}"
    print(line + ("  끝" if done else ""), flush=True)
    return done


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("-")]; folder = args[0] if args else "out"
    if "--watch" in sys.argv:
        while not show(folder):
            time.sleep(5)
    else:
        show(folder)
