"""영수증 글자 읽기 모델을 학습한다.

실행: .venv\\Scripts\\python train.py --steps 20000
이어서 학습: .venv\\Scripts\\python train.py --steps 20000 --resume out\\last.pt
만든 그림으로 배우고, data\\real 에 확인한 실제 줄이 있으면 섞어서 배운다.
"""
import argparse, time

import torch
import torch.nn as nn
from torch.utils.data import ConcatDataset, DataLoader

from common import HERE, Reader, Real, Synth, collate, decode, edit_distance


def evaluate(model, loader, dev):
    """줄이 통째로 맞은 비율과 글자 단위로 맞은 비율을 잰다."""
    model.eval(); lines = ok = chars = wrong = 0
    with torch.no_grad():
        for xs, _, _, texts in loader:
            pred = model(xs.to(dev)).argmax(2).cpu().tolist()
            for p, t in zip(pred, texts):
                got = decode(p); lines += 1; ok += got == t; chars += len(t); wrong += edit_distance(got, t)
    model.train()
    return (ok / lines, 1 - wrong / chars) if lines else (0.0, 0.0)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--steps", type=int, default=20000); ap.add_argument("--batch", type=int, default=64); ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--workers", type=int, default=6); ap.add_argument("--resume", default=""); ap.add_argument("--eval-every", type=int, default=1000)
    ap.add_argument("--real-repeat", type=int, default=20, help="실제 줄을 한 바퀴에 몇 번 되풀이해 보여 줄지")
    ap.add_argument("--extra", default="", help="같이 섞을 다른 자료 폴더. data 아래 이름, 예: aihub"); ap.add_argument("--extra-repeat", type=int, default=10)
    ap.add_argument("--out", default="out", help="모델을 저장할 폴더")
    a = ap.parse_args()
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    out = HERE / a.out; out.mkdir(exist_ok=True)

    real_train, real_val = Real("train"), Real("val")
    extra_train, extra_val = (Real("train", a.extra), Real("val", a.extra)) if a.extra else ([], [])
    train = ConcatDataset([Synth(a.steps * a.batch)] + [real_train] * (a.real_repeat if len(real_train) else 0) + [extra_train] * (a.extra_repeat if len(extra_train) else 0))
    loader = DataLoader(train, a.batch, shuffle=True, num_workers=a.workers, collate_fn=collate, drop_last=True, persistent_workers=a.workers > 0)
    val_synth = DataLoader(Synth(2000, seed=1), 128, collate_fn=collate)            # 늘 같은 2,000줄
    val_real = DataLoader(real_val, 128, collate_fn=collate) if len(real_val) else None
    val_extra = DataLoader(extra_val, 128, collate_fn=collate) if len(extra_val) else None
    if a.extra:
        print(f"섞는 자료 {a.extra}: 학습 {len(extra_train)}개 시험 {len(extra_val)}개, 한 바퀴에 {a.extra_repeat}번")
    print(f"장치 {dev}, 실제 줄 학습 {len(real_train)}개 시험 {len(real_val)}개, 묶음 {a.batch}, 걸음 {a.steps}")

    model = Reader().to(dev)
    opt = torch.optim.AdamW(model.parameters(), a.lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, a.lr, total_steps=a.steps, pct_start=0.05)
    step, best = 0, -1.0
    if a.resume:
        ck = torch.load(a.resume, map_location=dev); model.load_state_dict(ck["model"])
        print(f"{a.resume} 에서 이어서 학습합니다.")
    ctc = nn.CTCLoss(blank=0, zero_infinity=True)
    scaler = torch.amp.GradScaler(enabled=dev == "cuda")
    t0, run = time.time(), 0.0
    while step < a.steps:
        for xs, ys, ylen, _ in loader:
            with torch.autocast(dev, enabled=dev == "cuda"):
                logits = model(xs.to(dev))
            logp = logits.float().log_softmax(2).transpose(0, 1)                     # CTC 는 [칸, 장수, 글자 수] 를 받는다
            loss = ctc(logp, ys, torch.full((xs.shape[0],), logp.shape[0], dtype=torch.long), ylen)
            opt.zero_grad(set_to_none=True); scaler.scale(loss).backward(); scaler.unscale_(opt)
            nn.utils.clip_grad_norm_(model.parameters(), 5.0); scaler.step(opt); scaler.update(); sched.step()
            step += 1; run += loss.item()
            if step % 100 == 0:
                print(f"{step * 100 // a.steps:3d}%  걸음 {step}/{a.steps}  손실 {run / 100:.3f}  {time.time() - t0:.0f}초", flush=True); run = 0.0
            if step % a.eval_every == 0 or step == a.steps:
                line, char = evaluate(model, val_synth, dev)
                msg = f"  시험(만든 줄 2,000개): 줄 {line:.3f} 글자 {char:.3f}"
                score = line
                if val_real:
                    rl, rc = evaluate(model, val_real, dev); msg += f"   시험(실제 줄 {len(val_real.dataset)}개): 줄 {rl:.3f} 글자 {rc:.3f}"; score = rl   # 실제 줄이 있으면 그 점수로 고른다
                if val_extra:
                    el, ec = evaluate(model, val_extra, dev); msg += f"   시험({a.extra} 줄 {len(val_extra.dataset)}개): 줄 {el:.3f} 글자 {ec:.3f}"   # 참고로만 적고 모델을 고르는 데는 쓰지 않는다
                print(msg, flush=True)
                torch.save({"model": model.state_dict(), "best": max(best, score), "step": step}, out / "last.pt")
                if score > best:
                    best = score; torch.save({"model": model.state_dict(), "best": best, "step": step}, out / "best.pt"); print("  가장 좋은 모델로 저장: out\\best.pt")
            if step >= a.steps:
                break
    print(f"끝. 가장 좋은 값 {best:.3f}, {time.time() - t0:.0f}초")


if __name__ == "__main__":
    main()
