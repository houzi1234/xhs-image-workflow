"""Prepare one local note for manual publishing. Requires Python 3.9+."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import struct
import tempfile


def text(value, field, multiline=False):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field} 需要非空字符串")
    if not multiline and len(value.splitlines()) != 1 or "\x00" in value:
        raise ValueError(f"{field} 含有无效字符")
    return value.strip()


def read_note(path):
    note = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(note, dict):
        raise ValueError("note.json 顶层应为对象")
    if note.get("rights_confirmed") is not True:
        raise ValueError("未确认发布权利。请先核实授权，确认后将 rights_confirmed 设为 true")
    if not isinstance(note.get("ai_generated"), bool):
        raise ValueError("ai_generated 应为 true 或 false")
    title = text(note.get("title"), "title")
    body = text(note.get("body"), "body", multiline=True)
    if not isinstance(note.get("tags"), list):
        raise ValueError("tags 应为字符串数组，无话题请填写 []")
    tags = [text(item, "tags") for item in note["tags"]]
    if any("#" in tag or "＃" in tag or any(c.isspace() for c in tag) for tag in tags):
        raise ValueError("每个话题请单独填写，去掉 # 和空白字符")
    if not isinstance(note.get("images"), list) or not note["images"]:
        raise ValueError("images 至少需要一张配图的相对路径")
    draft = title + "\n\n" + body
    if tags:
        draft += "\n\n" + " ".join("#" + tag for tag in tags)
    return draft + "\n", note["images"], note["ai_generated"]


def source_path(root, name):
    if (not isinstance(name, str) or not name or ":" in name or "\\" in name
            or name.startswith("/") or ".." in name.split("/") or "\x00" in name):
        raise ValueError("images 只能使用稿件目录内的相对路径，使用 / 分隔")
    source = (root / name).resolve()
    if not source.is_relative_to(root):
        raise ValueError("图片路径指向稿件目录外")
    if not source.is_file():
        raise ValueError(f"找不到图片 {name}")
    return source


def image_digest(path, ext):
    # Check file signatures only. A visual review still matters.
    with path.open("rb") as stream:
        start = stream.read(24)
        if len(start) < 24:
            raise ValueError("图片文件过短")
        stream.seek(-12, 2)
        end = stream.read()
        png = (ext == ".png" and start[:16] == b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
               and all(struct.unpack(">II", start[16:24]))
               and end == b"\x00\x00\x00\x00IEND\xaeB`\x82")
        jpeg = (ext in (".jpg", ".jpeg") and start.startswith(b"\xff\xd8\xff")
                and end.endswith(b"\xff\xd9"))
        if not (png or jpeg):
            raise ValueError("请检查图片是否完整，且后缀与实际 PNG、JPEG 格式一致")
        stream.seek(0)
        digest = hashlib.sha256()
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
        return digest.digest()


def checklist(files, ai):
    lines = [
        "# 发布核对清单", "", "仅供本人核对。当前状态为已备稿，尚未发布。", "",
        "## 图片顺序", "",
        *[f"- [ ] {'封面' if i == 1 else '配图 ' + str(i)} · `images/{name}`"
          for i, name in enumerate(files, 1)],
        "", "## 提交前", "",
        "- [ ] 逐张打开，核对裁切、清晰度、顺序、署名和使用许可。",
        "- [ ] 检查面部、地址、联系方式、客户信息和照片定位等元数据。",
        "- [ ] 已使用 AI，请按平台当前要求如实声明，保留已有标识。" if ai else
        "- [ ] 当前记录为未使用 AI。请复核图文制作过程，若有误请更正并按要求声明。",
        "- [ ] 确认商业合作、推广信息和其他需要披露的内容。",
        "- [ ] 在官方客户端确认账号，按顺序选图，分开粘贴标题与正文，确认话题生效。",
        "- [ ] 预览最终笔记和可见范围，检查是否已发过，再由本人决定是否发布。",
        "", "## 提交后", "",
        "- [ ] 核实发布结果。若还在审核或结果不明，先查状态，避免重复投稿。",
        "- 实际发布时间与链接（自留）", "",
    ]
    return "\n".join(lines)


def prepare(path, destination):
    path = path.resolve(strict=True)
    draft, images, ai = read_note(path)
    if destination.exists() or destination.is_symlink():
        raise ValueError("输出目录已存在，请另选新目录")
    files, seen = [], {}
    width = max(2, len(str(len(images))))
    with tempfile.TemporaryDirectory() as temporary:
        staged = Path(temporary)
        (staged / "images").mkdir()
        for index, raw in enumerate(images, 1):
            try:
                source = source_path(path.parent, raw)
                ext = Path(raw).suffix.lower()
                filename = f"{index:0{width}d}{ext}"
                copy = staged / "images" / filename
                shutil.copyfile(source, copy)
                digest = image_digest(copy, ext)
                if digest in seen:
                    raise ValueError(f"与第 {seen[digest]} 张内容相同")
                seen[digest] = index
                files.append(filename)
            except (ValueError, OSError, RuntimeError) as error:
                raise ValueError(f"第 {index} 张图片有误。{error}") from error
        (staged / "发布稿.txt").write_text(draft, encoding="utf-8")
        (staged / "发布核对清单.md").write_text(checklist(files, ai), encoding="utf-8")
        shutil.copytree(staged, destination, copy_function=shutil.copyfile)
    return len(files)


def main():
    parser = argparse.ArgumentParser(description="只在本地整理一篇笔记，最后由本人手动发布")
    parser.add_argument("note", type=Path, help="note.json 文件")
    parser.add_argument("output", type=Path, help="尚不存在的输出目录")
    args = parser.parse_args()
    try:
        count = prepare(args.note, args.output)
    except (OSError, ValueError, RuntimeError) as error:
        parser.exit(1, f"备稿失败。{error}\n")
    print(f"已整理 {count} 张图片，尚未发布。请查看 {args.output / '发布核对清单.md'}")


if __name__ == "__main__":
    main()
