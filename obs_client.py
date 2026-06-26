"""İTÜ ÖBS (obs.itu.edu.tr) veri istemcisi."""
from __future__ import annotations

import html as html_lib
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any

BASE = "https://obs.itu.edu.tr"
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"

PLAN_TYPES = [
    {"code": "on-lisans", "label": "Ön Lisans"},
    {"code": "lisans", "label": "Lisans"},
    {"code": "cap", "label": "ÇAP"},
    {"code": "yandal", "label": "Yandal"},
    {"code": "muhendislik-tamamlama", "label": "Mühendislik Tamamlama"},
    {"code": "bilimsel-hazirlik", "label": "Bilimsel Hazırlık"},
    {"code": "yuksek-lisans", "label": "Yüksek Lisans"},
    {"code": "tezsiz-yuksek-lisans", "label": "Tezsiz Yüksek Lisans"},
    {"code": "yuksek-lisans-ikinci-ogretim", "label": "YL II. Öğretim (Tezsiz)"},
    {"code": "doktora", "label": "Doktora"},
    {"code": "uolp", "label": "UOLP"},
]


@dataclass
class CourseRef:
    semester: int
    brans: str | None
    ders_no: str | None
    code: str
    title: str
    elective: bool = False
    elective_label: str | None = None


@dataclass
class PlanGraph:
    plan_id: int
    title: str
    courses: list[dict[str, Any]] = field(default_factory=list)
    edges: list[dict[str, str]] = field(default_factory=list)
    semesters: list[int] = field(default_factory=list)


def _request(url: str, method: str = "GET", data: dict | None = None) -> str:
    headers = {"User-Agent": USER_AGENT}
    body = None
    if data is not None:
        encoded = urllib.parse.urlencode(data)
        if method == "GET":
            url = f"{url}?{encoded}"
        else:
            body = encoded.encode()
            headers["Content-Type"] = "application/x-www-form-urlencoded"
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=45) as resp:
        return resp.read().decode("utf-8", "replace")


@lru_cache(maxsize=1)
def get_faculties() -> list[dict[str, str]]:
    html = _request(f"{BASE}/public/DersPlan")
    options = re.findall(
        r'<select id="akademikBirimId"[^>]*>(.*?)</select>',
        html,
        re.DOTALL,
    )
    if not options:
        return []
    return [
        {"id": oid, "name": html_lib.unescape(name.strip())}
        for oid, name in re.findall(r'<option value="(\d+)">([^<]+)</option>', options[0])
        if oid
    ]


def get_plan_types() -> list[dict[str, str]]:
    return PLAN_TYPES


def get_programs(birim_id: str, plan_type: str) -> list[dict[str, str]]:
    raw = _request(
        f"{BASE}/public/DersPlan/GetAkademikProgramByBirimIdAndPlanTipi",
        method="POST",
        data={"birimId": birim_id, "planTipiKodu": plan_type},
    )
    data = json.loads(raw)
    return [
        {"code": item["programKodu"], "name": item["programAdi"]}
        for item in data
    ]


def get_plan_iterations(program_code: str, plan_type: str) -> list[dict[str, Any]]:
    html = _request(
        f"{BASE}/public/DersPlan/DersPlanlariList",
        data={"PlanTipiKodu": plan_type, "programKodu": program_code},
    )
    title_match = re.search(r"<h1>([^<]+)</h1>", html)
    title = html_lib.unescape(title_match.group(1).strip()) if title_match else program_code

    rows = re.findall(
        r'DersPlanDetay/(\d+)[^>]*>Detay</a>\s*</td>\s*<td>([^<]+)</td>',
        html,
        re.DOTALL,
    )
    return [
        {
            "id": int(plan_id),
            "label": html_lib.unescape(label.strip()),
            "program_title": title,
        }
        for plan_id, label in rows
    ]


def _parse_plan_courses(html: str) -> tuple[str, list[CourseRef]]:
    title_match = re.search(r"<h1>([^<]+)</h1>", html)
    subtitle_match = re.search(r"<h2>([^<]+)</h2>", html)
    title = html_lib.unescape(title_match.group(1).strip()) if title_match else "Ders Planı"
    if subtitle_match:
        title += " — " + html_lib.unescape(subtitle_match.group(1).strip())

    semester = None
    courses: list[CourseRef] = []
    seen: set[tuple[str | None, str | None, int]] = set()

    row_pattern = re.compile(r"<tr>\s*<td>(.*?)</td>\s*<td>(.*?)</td>", re.DOTALL)
    for chunk in html.split("<tbody>"):
        sem_match = re.search(r"<h2>(\d+)\.\s*Yar", chunk)
        if sem_match:
            semester = int(sem_match.group(1))
        if semester is None:
            continue
        for row_html in row_pattern.findall(chunk):
            link_match = re.search(
                r"DersBilgi\?bransKodu=([^&]+)&amp;dersNo=([^\"]+)[^>]*>\s*([^<\n]+)",
                row_html[0],
            )
            title_text = re.sub(r"<[^>]+>", " ", row_html[1])
            title_text = html_lib.unescape(re.sub(r"\s+", " ", title_text).strip())

            if link_match:
                brans, ders_no, code = link_match.group(1), link_match.group(2), link_match.group(1)
                display = html_lib.unescape(link_match.group(3).strip())
                key = (brans, ders_no, semester)
                if key in seen:
                    continue
                seen.add(key)
                courses.append(
                    CourseRef(
                        semester=semester,
                        brans=brans,
                        ders_no=ders_no,
                        code=display,
                        title=title_text,
                    )
                )
            elif "Courses" in row_html[0] or "Seçime" in title_text or "Seçmeli" in title_text:
                slot_label = title_text or "Seçmeli Ders"
                key = (None, slot_label, semester)
                if key in seen:
                    continue
                seen.add(key)
                courses.append(
                    CourseRef(
                        semester=semester,
                        brans=None,
                        ders_no=None,
                        code=f"SEÇMELİ ({semester}. yy)",
                        title=slot_label,
                        elective=True,
                        elective_label=slot_label,
                    )
                )

    return title, courses


def _extract_prereq_cell(html: str) -> str | None:
    for pattern in (
        r"Ders &#xD6;n&#x15F;artlar&#x131;</td>\s*<td>(.*?)</td>",
        r"Ders Önşartları</td>\s*<td>(.*?)</td>",
    ):
        match = re.search(pattern, html, re.DOTALL | re.IGNORECASE)
        if match:
            return match.group(1)
    return None


def _parse_prerequisites(raw_html: str) -> dict[str, Any]:
    cell = _extract_prereq_cell(raw_html)
    if cell is None:
        return {"text": "Yok", "courses": [], "groups": []}

    text = re.sub(r"<br\s*/?>", "\n", cell, flags=re.IGNORECASE)
    text = re.sub(r"<span[^>]*style=['\"]color:\s*green[^'\"]*['\"][^>]*>\s*Veya\s*</span>", "\nVEYA\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html_lib.unescape(text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n\s*\n", "\n", text).strip()

    if not text or text.lower() in {"yok", "-", ""}:
        return {"text": "Yok", "courses": [], "groups": []}

    codes = re.findall(r"\b([A-Z]{2,4})\s+(\d{2,4}[A-Z]?)\b", text)
    unique: list[str] = []
    for brans, num in codes:
        code = f"{brans} {num}"
        if code not in unique:
            unique.append(code)

    groups = [part.strip() for part in re.split(r"\nVEYA\n|(?<=\))\s*Veya\s*(?=\()", text) if part.strip()]

    return {"text": text, "courses": unique, "groups": groups}


def _fetch_course_detail(brans: str, ders_no: str) -> dict[str, Any]:
    params = urllib.parse.urlencode({"bransKodu": brans, "dersNo": ders_no})
    url = f"{BASE}/public/DersBilgi/DersBilgiSearch?{params}"
    try:
        html = _request(url)
        return _parse_prerequisites(html)
    except urllib.error.HTTPError as exc:
        return {"text": f"HTTP {exc.code}", "courses": [], "groups": []}
    except Exception as exc:  # noqa: BLE001
        return {"text": str(exc), "courses": [], "groups": []}


def _normalize_code(code: str) -> str:
    return re.sub(r"\s+", " ", code.strip().upper())


def _codes_equivalent(plan_code: str, prereq_code: str) -> bool:
    """MAT 103E ile MAT 103 gibi denk kodları eşleştir."""
    left = _normalize_code(plan_code)
    right = _normalize_code(prereq_code)
    if left == right:
        return True
    match_left = re.match(r"^([A-Z]{2,4})\s+(\d+)", left)
    match_right = re.match(r"^([A-Z]{2,4})\s+(\d+)", right)
    if match_left and match_right:
        return (
            match_left.group(1) == match_right.group(1)
            and match_left.group(2) == match_right.group(2)
        )
    return False


def _prereq_in_plan(prereq_code: str, plan_codes: set[str]) -> bool:
    prereq_norm = _normalize_code(prereq_code)
    if prereq_norm in plan_codes:
        return True
    return any(_codes_equivalent(plan_code, prereq_norm) for plan_code in plan_codes)


def build_plan_graph(plan_id: int, max_workers: int = 6) -> PlanGraph:
    html = _request(f"{BASE}/public/DersPlan/DersPlanDetay/{plan_id}")
    title, course_refs = _parse_plan_courses(html)

    fetchable = [c for c in course_refs if c.brans and c.ders_no]
    prereq_map: dict[tuple[str, str], dict[str, Any]] = {}

    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        futures = {
            pool.submit(_fetch_course_detail, c.brans, c.ders_no): (c.brans, c.ders_no)
            for c in fetchable
        }
        for future in as_completed(futures):
            key = futures[future]
            prereq_map[key] = future.result()
            time.sleep(0.05)

    plan_codes = {_normalize_code(c.code) for c in course_refs if not c.elective}
    code_lookup = {_normalize_code(c.code): c for c in course_refs if not c.elective}

    courses_out: list[dict[str, Any]] = []
    edges: list[dict[str, str]] = []
    edge_keys: set[tuple[str, str]] = set()

    for ref in course_refs:
        item: dict[str, Any] = {
            "id": ref.code,
            "code": ref.code,
            "title": ref.title,
            "semester": ref.semester,
            "elective": ref.elective,
            "brans": ref.brans,
            "dersNo": ref.ders_no,
            "prerequisites": {"text": "Yok", "courses": [], "groups": []},
        }
        if ref.brans and ref.ders_no:
            item["prerequisites"] = prereq_map.get((ref.brans, ref.ders_no), item["prerequisites"])
        courses_out.append(item)

        if ref.elective:
            continue

        target = _normalize_code(ref.code)
        for prereq in item["prerequisites"]["courses"]:
            prereq_norm = _normalize_code(prereq)
            in_plan = _prereq_in_plan(prereq_norm, plan_codes)
            # Diyagramda yalnızca plandaki gerçek önkoşul bağlantıları gösterilir.
            # "Veya" alternatifleri (MAT 101, JDF 122 vb.) detay panelinde kalır.
            if not in_plan:
                continue
            resolved_from = next(
                (pc for pc in plan_codes if _codes_equivalent(pc, prereq_norm)),
                prereq_norm,
            )
            key = (resolved_from, target)
            if key in edge_keys:
                continue
            edge_keys.add(key)
            edges.append(
                {
                    "from": resolved_from,
                    "to": target,
                    "inPlan": True,
                }
            )

    semesters = sorted({c["semester"] for c in courses_out})

    return PlanGraph(
        plan_id=plan_id,
        title=title,
        courses=courses_out,
        edges=edges,
        semesters=semesters,
    )


def plan_graph_to_dict(graph: PlanGraph) -> dict[str, Any]:
    return {
        "planId": graph.plan_id,
        "title": graph.title,
        "semesters": graph.semesters,
        "courses": graph.courses,
        "edges": graph.edges,
        "source": f"{BASE}/public/DersPlan/DersPlanDetay/{graph.plan_id}",
    }
