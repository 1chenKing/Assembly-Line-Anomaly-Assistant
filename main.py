import json
import os
from datetime import datetime, timedelta
from typing import Optional

import chromadb
import pandas as pd
import requests
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

load_dotenv()

API_KEY = os.getenv("QWEN_API_KEY", "sk-xxx")
LLM_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions"
LLM_MODEL = "qwen3.7-max"

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CSV_FILE = os.path.join(BASE_DIR, "data", "fault_knowledge.csv")
HISTORY_FILE = os.path.join(BASE_DIR, "data", "fault_records.csv")
CHROMA_PATH = os.path.join(BASE_DIR, "chroma_data")
COLLECTION_NAME = "fault_assistant_kb"
STATIC_DIR = os.path.join(BASE_DIR, "static")
TEMPLATE_DIR = os.path.join(BASE_DIR, "templates")
INDEX_FILE = os.path.join(TEMPLATE_DIR, "index.html")
DASHBOARD_FILE = os.path.join(TEMPLATE_DIR, "dashboard.html")
RESULT_FILE = os.path.join(TEMPLATE_DIR, "result.html")
WORK_ORDERS_PAGE = os.path.join(TEMPLATE_DIR, "work-orders.html")
CATALOG_PAGE = os.path.join(TEMPLATE_DIR, "catalog.html")
WORK_ORDERS_FILE = os.path.join(BASE_DIR, "data", "work_orders.json")
DISTANCE_THRESHOLD = 1.1

app = FastAPI(
    title="Assembly Fault Assistant API",
    description="RAG retrieval, history analytics, and LLM diagnosis",
    version="2.0.0",
)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


def load_fault_data() -> dict:
    if not os.path.exists(CSV_FILE):
        return {}

    df = pd.read_csv(CSV_FILE, encoding="utf-8")
    return {row["fault_code"]: row.to_dict() for _, row in df.iterrows()}


FAULT_DATA = load_fault_data()


def get_qwen_embedding(text: str):
    headers = {"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"}
    body = {"model": "text-embedding-v2", "input": text}
    response = requests.post(
        "https://dashscope.aliyuncs.com/compatible-mode/v1/embeddings",
        headers=headers,
        json=body,
        timeout=30,
    )
    response.raise_for_status()
    return response.json()["data"][0]["embedding"]


class QwenEmbeddingFunction:
    def name(self):
        return "qwen-embedding-v2"

    def _embed(self, texts):
        if isinstance(texts, str):
            texts = [texts]
        return [get_qwen_embedding(item) for item in texts]

    def __call__(self, input):
        return self._embed(input)

    def embed_query(self, input):
        return self._embed(input)

    def embed_documents(self, input):
        return self._embed(input)


def get_collection():
    if not os.path.exists(CHROMA_PATH):
        return None

    client = chromadb.PersistentClient(path=CHROMA_PATH)
    try:
        return client.get_collection(
            name=COLLECTION_NAME,
            embedding_function=QwenEmbeddingFunction(),
        )
    except Exception:
        return None


COLLECTION = get_collection()
LATEST_DIAGNOSIS = {}

VALID_WO_STATUSES = ["待处理", "处理中", "已修复", "已关闭"]
WORK_ORDER_STATUS_LABELS = {
    "待处理": "待处理",
    "处理中": "处理中",
    "已修复": "已修复",
    "已关闭": "已关闭",
}


def load_work_orders() -> list[dict]:
    if not os.path.exists(WORK_ORDERS_FILE):
        return []
    try:
        with open(WORK_ORDERS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, list) else []
    except Exception:
        return []


def save_work_orders(orders: list[dict]) -> None:
    os.makedirs(os.path.dirname(WORK_ORDERS_FILE), exist_ok=True)
    with open(WORK_ORDERS_FILE, "w", encoding="utf-8") as f:
        json.dump(orders, f, ensure_ascii=False, indent=2)


def next_wo_id(orders: list[dict]) -> str:
    today = datetime.now().strftime("%Y%m%d")
    prefix = f"WO-{today}-"
    seqs = []
    for order in orders:
        wid = str(order.get("wo_id") or "")
        if wid.startswith(prefix):
            tail = wid[len(prefix):]
            if tail.isdigit():
                seqs.append(int(tail))
    seq = max(seqs) + 1 if seqs else 1
    return f"{prefix}{seq:03d}"


def create_work_order(result: dict) -> dict:
    """把一次报障/诊断落成一张报修工单（自动生成工单号）。"""
    orders = load_work_orders()
    now = datetime.now().isoformat()
    wo = {
        "wo_id": next_wo_id(orders),
        "created_at": result.get("timestamp", now),
        "updated_at": now,
        "description": result.get("user_description") or result.get("description") or "",
        "machine_id": result.get("machine_id"),
        "operator": result.get("operator"),
        "fault_code": result.get("fault_code"),
        "system": result.get("system"),
        "severity": result.get("severity"),
        "diagnosis": result.get("diagnosis"),
        "diagnosis_sections": result.get("diagnosis_sections"),
        "priority_alert": result.get("priority_alert"),
        "message": result.get("message"),
        "hint": result.get("hint"),
        "basis": result.get("basis"),
        "frequency": result.get("frequency"),
        "retrieval": result.get("retrieval"),
        "llm_usage": result.get("llm_usage"),
        "status": "待处理",
    }
    orders.insert(0, wo)
    save_work_orders(orders)
    return wo


def update_work_order_status(wo_id: str, status: str) -> Optional[dict]:
    orders = load_work_orders()
    for order in orders:
        if order.get("wo_id") == wo_id:
            order["status"] = status
            order["updated_at"] = datetime.now().isoformat()
            save_work_orders(orders)
            return order
    return None


def work_order_summary(orders: list[dict]) -> dict:
    today = datetime.now().strftime("%Y-%m-%d")
    return {
        "total": len(orders),
        "pending": sum(1 for o in orders if o.get("status") == "待处理"),
        "processing": sum(1 for o in orders if o.get("status") == "处理中"),
        "resolved": sum(1 for o in orders if o.get("status") in ("已修复", "已关闭")),
        "today_new": sum(1 for o in orders if str(o.get("created_at", "")).startswith(today)),
    }


def normalize_text(value) -> str:
    if pd.isna(value):
        return ""
    return str(value).replace("?", "")


def load_history_df() -> pd.DataFrame:
    if not os.path.exists(HISTORY_FILE):
        return pd.DataFrame()

    df = pd.read_csv(HISTORY_FILE, encoding="utf-8")
    for column in ["machine_id", "machine_type", "fault_code", "severity", "system", "description", "status", "operator", "shift"]:
        if column in df.columns:
            df[column] = df[column].apply(normalize_text)

    df["timestamp"] = pd.to_datetime(df["timestamp"])
    df["downtime_min"] = pd.to_numeric(df["downtime_min"], errors="coerce").fillna(0)
    return df


def load_fault_df() -> pd.DataFrame:
    if not os.path.exists(CSV_FILE):
        return pd.DataFrame()

    df = pd.read_csv(CSV_FILE, encoding="utf-8")
    for column in df.columns:
        df[column] = df[column].apply(normalize_text)
    return df


def recognize_fault(description: str):
    if COLLECTION is None:
        return None, None, None, None

    results = COLLECTION.query(query_texts=[description], n_results=3)
    top_distance = results["distances"][0][0]
    top_meta = results["metadatas"][0][0]
    top_doc = results["documents"][0][0]
    top_id = results["ids"][0][0] if results.get("ids") else None

    if top_distance > DISTANCE_THRESHOLD:
        return None, top_doc, top_distance, top_id

    return top_meta["fault_code"], top_doc, top_distance, top_id


def is_high_severity(severity: Optional[str]) -> bool:
    if not severity:
        return False
    text = str(severity).strip().lower()
    return any(token in text for token in ["high", "critical", "高", "严重"])


def filter_history(df: pd.DataFrame, days: Optional[int] = None, machine_id: Optional[str] = None, fault_code: Optional[str] = None) -> pd.DataFrame:
    filtered = df.copy()
    if filtered.empty:
        return filtered

    latest = filtered["timestamp"].max()
    if days:
        filtered = filtered[filtered["timestamp"] >= latest - timedelta(days=days - 1)]
    if machine_id:
        filtered = filtered[filtered["machine_id"] == machine_id]
    if fault_code:
        filtered = filtered[filtered["fault_code"] == fault_code.upper()]
    return filtered


def analyze_frequency(fault_code: str, machine_id: Optional[str] = None) -> Optional[dict]:
    df = load_history_df()
    if df.empty:
        return None

    code_df = df[df["fault_code"] == fault_code]
    if code_df.empty:
        return {"note": "暂无历史记录", "is_frequent": False}

    latest = df["timestamp"].max()
    last7 = code_df[code_df["timestamp"] >= latest - timedelta(days=7)]
    machine_recent = pd.DataFrame()
    if machine_id:
        machine_recent = df[
            (df["machine_id"] == machine_id) &
            (df["timestamp"] >= latest - timedelta(days=30))
        ]

    result = {
        "fault_code": fault_code,
        "total_count": int(len(code_df)),
        "last_7_days": int(len(last7)),
        "avg_downtime_min": round(float(code_df["downtime_min"].mean()), 1),
        "max_downtime_min": int(code_df["downtime_min"].max()),
        "affected_machines": code_df["machine_id"].astype(str).unique().tolist(),
        "is_frequent": len(last7) >= 3,
    }
    if machine_id:
        result["machine_30days_faults"] = int(len(machine_recent))
        result["machine_30days_downtime_min"] = int(machine_recent["downtime_min"].sum())
    return result


def build_priority_alert(fault_info: dict, frequency: Optional[dict]) -> Optional[dict]:
    frequent = bool(frequency and frequency.get("is_frequent"))
    high_severity = is_high_severity(fault_info.get("severity"))

    if not frequent and not high_severity:
        return None

    return {
        "level": "high" if high_severity else "warning",
        "title": "高优先级风险提醒" if high_severity else "频发故障提醒",
        "message": (
            "该故障风险较高，请先停机、断电并完成安全隔离，再继续排查。"
            if high_severity else
            "该故障近期反复出现，建议优先复核重复根因。"
        ),
        "actions": [
            "先停机",
            "先断电",
            "先检查安全隔离",
        ] + (["复核近 7 天重复故障点"] if frequent else []),
    }


def split_text_items(text: str) -> list[str]:
    cleaned = normalize_text(text)
    if not cleaned:
        return []
    parts = cleaned.replace("；", "\n").replace("。", "\n").replace("/", "\n").splitlines()
    return [part.strip(" 1234567890.-") for part in parts if part.strip()]


def parse_diagnosis_sections(text: str, fault_info: dict, frequency: Optional[dict]) -> dict:
    sections = {
        "fault_judgment": [],
        "possible_causes": [],
        "handling_steps": [],
        "safety_notes": [],
        "tools_needed": [],
    }

    heading_map = {
        "故障判断": "fault_judgment",
        "故障分析": "fault_judgment",
        "可能原因": "possible_causes",
        "原因": "possible_causes",
        "处理步骤": "handling_steps",
        "处理建议": "handling_steps",
        "安全提醒": "safety_notes",
        "安全注意": "safety_notes",
        "所需工具": "tools_needed",
        "工具": "tools_needed",
    }

    current = "fault_judgment"
    for raw_line in (text or "").splitlines():
        line = raw_line.strip(" -*")
        if not line:
            continue

        normalized = line.replace("：", ":")
        switched = False
        for heading, target in heading_map.items():
            if normalized.startswith(heading):
                current = target
                switched = True
                remainder = normalized.split(":", 1)[1].strip() if ":" in normalized else ""
                if remainder:
                    sections[current].append(remainder)
                break

        if switched:
            continue

        if any(token in normalized for token in ["安全", "断电", "停机", "防护", "隔离"]):
            sections["safety_notes"].append(line)
        elif any(token in normalized for token in ["工具", "扳手", "万用表", "测温", "手套"]):
            sections["tools_needed"].append(line)
        elif normalized[:1].isdigit():
            sections["handling_steps"].append(line)
        else:
            sections[current].append(line)

    if not sections["fault_judgment"]:
        sections["fault_judgment"].append(f"识别故障代码为 {fault_info.get('fault_code', '--')}。")
    if frequency and frequency.get("is_frequent"):
        sections["fault_judgment"].insert(0, "近 7 天内重复出现，属于频发故障。")
    if not sections["possible_causes"]:
        sections["possible_causes"] = split_text_items(fault_info.get("cause", ""))
    if not sections["handling_steps"]:
        sections["handling_steps"] = split_text_items(fault_info.get("suggestion", ""))
    if not sections["safety_notes"]:
        sections["safety_notes"] = split_text_items(fault_info.get("safety_notes", ""))
    if not sections["tools_needed"]:
        sections["tools_needed"] = split_text_items(fault_info.get("tools_needed", ""))

    for key, fallback in [
        ("possible_causes", "暂无可能原因"),
        ("handling_steps", "暂无处理步骤"),
        ("safety_notes", "暂无安全提醒"),
        ("tools_needed", "暂无所需工具"),
    ]:
        if not sections[key]:
            sections[key] = [fallback]

    return sections


def build_diagnosis_basis(fault_info: dict, matched_doc: Optional[str], distance: Optional[float], frequency: Optional[dict], doc_id: Optional[str]) -> dict:
    return {
        "matched_fault_code": fault_info.get("fault_code"),
        "knowledge_hit": (matched_doc or "")[:260],
        "retrieval_distance": round(float(distance), 4) if distance is not None else None,
        "retrieval_doc_id": doc_id,
        "history_summary": {
            "total_count": frequency.get("total_count", 0) if frequency else 0,
            "last_7_days": frequency.get("last_7_days", 0) if frequency else 0,
            "is_frequent": frequency.get("is_frequent", False) if frequency else False,
        },
        "standard_suggestion": fault_info.get("suggestion"),
        "related_parts": fault_info.get("related_parts"),
    }


def build_fallback_diagnosis_text(fault_info: dict, frequency: Optional[dict]) -> str:
    freq_text = "历史频次正常。"
    if frequency and frequency.get("total_count", 0) > 0:
        freq_text = (
            f"历史次数：{frequency['total_count']}。\n"
            f"最近7天：{frequency['last_7_days']}。\n"
            f"平均停机：{frequency['avg_downtime_min']} 分钟。"
        )

    return "\n".join([
        f"故障判断：识别到 {fault_info.get('fault_code', '--')}，请优先核对现场状态。",
        f"可能原因：{normalize_text(fault_info.get('cause')) or '暂无。'}",
        f"处理步骤：{normalize_text(fault_info.get('suggestion')) or '暂无。'}",
        f"安全提醒：{normalize_text(fault_info.get('safety_notes')) or '停机后再检修。'}",
        f"所需工具：{normalize_text(fault_info.get('tools_needed')) or '按现场配置。'}",
        f"历史判断：{freq_text}",
    ])


def get_machine_options(df: pd.DataFrame) -> list[str]:
    if df.empty or "machine_id" not in df.columns:
        return []
    return sorted([item for item in df["machine_id"].dropna().astype(str).unique().tolist() if item])


def get_fault_options(df: pd.DataFrame) -> list[str]:
    if df.empty or "fault_code" not in df.columns:
        return []
    return sorted([item for item in df["fault_code"].dropna().astype(str).unique().tolist() if item])


def get_trend_analytics(days: int = 30, machine_id: Optional[str] = None) -> dict:
    df = filter_history(load_history_df(), days=days, machine_id=machine_id)
    all_df = load_history_df()

    payload = {
        "filters": {"days": days, "machine_id": machine_id},
        "machine_options": get_machine_options(all_df),
        "fault_options": get_fault_options(all_df),
        "daily_counts": [],
        "daily_downtime": [],
        "last_7_days": {"dates": [], "counts": []},
        "top_faults": [],
        "overview": {
            "total_faults": 0,
            "total_downtime": 0,
            "frequent_faults": 0,
            "active_machines": 0,
        },
    }

    if df.empty:
        return payload

    df["date"] = df["timestamp"].dt.strftime("%Y-%m-%d")
    daily_counts = df.groupby("date").size().reset_index(name="count").tail(12)
    daily_downtime = df.groupby("date")["downtime_min"].sum().reset_index(name="downtime").tail(12)

    latest = df["timestamp"].max()
    last_7_base = latest - timedelta(days=6)
    last_7_dates = [(last_7_base + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(7)]
    last_7_map = df[df["timestamp"] >= last_7_base].groupby("date").size().to_dict()

    fault_counts = df.groupby("fault_code").size().reset_index(name="count")
    top_faults = (
        df.groupby("fault_code")
        .agg(count=("fault_code", "size"), downtime=("downtime_min", "sum"))
        .reset_index()
        .sort_values(["count", "downtime"], ascending=[False, False])
        .head(8)
    )

    payload.update({
        "daily_counts": daily_counts.to_dict(orient="records"),
        "daily_downtime": daily_downtime.to_dict(orient="records"),
        "last_7_days": {
            "dates": last_7_dates,
            "counts": [int(last_7_map.get(day, 0)) for day in last_7_dates],
        },
        "top_faults": top_faults.to_dict(orient="records"),
        "overview": {
            "total_faults": int(len(df)),
            "total_downtime": int(df["downtime_min"].sum()),
            "frequent_faults": int(len(fault_counts[fault_counts["count"] >= 3])),
            "active_machines": int(df["machine_id"].nunique()),
        },
    })
    return payload


def get_records_payload(days: int = 30, machine_id: Optional[str] = None, fault_code: Optional[str] = None, limit: int = 20) -> dict:
    all_df = load_history_df()
    df = filter_history(all_df, days=days, machine_id=machine_id, fault_code=fault_code)
    df = df.sort_values("timestamp", ascending=False)

    records = []
    for _, row in df.head(limit).iterrows():
        records.append({
            "timestamp": row["timestamp"].strftime("%Y-%m-%d %H:%M"),
            "machine_id": row["machine_id"],
            "fault_code": row["fault_code"],
            "severity": row["severity"],
            "downtime_min": int(row["downtime_min"]),
            "operator": row["operator"],
            "status": row["status"],
            "description": row["description"],
        })

    return {
        "filters": {
            "days": days,
            "machine_id": machine_id,
            "fault_code": fault_code,
            "limit": limit,
        },
        "machine_options": get_machine_options(all_df),
        "fault_options": get_fault_options(all_df),
        "records": records,
        "total": int(len(df)),
    }


def call_llm(system_prompt: str, user_message: str, temperature: float = 0.3, max_tokens: int = 900):
    headers = {"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"}
    body = {
        "model": LLM_MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_message},
        ],
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    try:
        response = requests.post(LLM_URL, headers=headers, json=body, timeout=60)
        data = response.json()
        if "choices" not in data:
            return f"[LLM failed] {data}", {}
        return data["choices"][0]["message"]["content"], data.get("usage", {})
    except requests.exceptions.Timeout:
        return "[LLM timeout]", {}
    except Exception as exc:
        return f"[LLM exception] {str(exc)}", {}


class DiagnoseRequest(BaseModel):
    description: str = Field(..., min_length=2, description="故障描述")
    machine_id: Optional[str] = Field(None, description="机台编号")
    operator: Optional[str] = Field(None, description="操作员")


class WorkOrderUpdate(BaseModel):
    status: str = Field(..., description="目标状态")


@app.post("/diagnose")
def diagnose(request: DiagnoseRequest):
    global LATEST_DIAGNOSIS
    fault_code, matched_doc, distance, doc_id = recognize_fault(request.description)
    if fault_code is None:
        result = {
            "success": False,
            "message": "未能识别该故障，请补充设备、报警值、异味异响等信息。",
            "hint": "建议补充更详细的现场描述。",
            "description": request.description,
            "machine_id": request.machine_id,
            "operator": request.operator,
            "timestamp": datetime.now().isoformat(),
        }
        wo = create_work_order(result)
        result["wo_id"] = wo["wo_id"]
        result["work_order_status"] = wo["status"]
        LATEST_DIAGNOSIS = result
        return result

    fault_info = FAULT_DATA.get(fault_code)
    if fault_info is None:
        result = {
            "success": False,
            "message": f"已识别故障代码 {fault_code}，但基础数据缺失。",
            "description": request.description,
            "machine_id": request.machine_id,
            "operator": request.operator,
            "fault_code": fault_code,
            "timestamp": datetime.now().isoformat(),
        }
        wo = create_work_order(result)
        result["wo_id"] = wo["wo_id"]
        result["work_order_status"] = wo["status"]
        LATEST_DIAGNOSIS = result
        return result

    frequency = analyze_frequency(fault_code, request.machine_id)
    basis = build_diagnosis_basis(fault_info, matched_doc, distance, frequency, doc_id)

    system_prompt = (
        "你是一名资深汽车装配线设备维修工程师。"
        "请严格依据提供的知识库文档、基础数据和历史统计输出结论。"
        "请用中文输出，并按以下标题组织：故障判断、可能原因、处理步骤、安全提醒、所需工具。"
        "处理步骤尽量写成清晰的分点。"
    )

    frequency_text = "暂无历史数据。"
    if frequency and frequency.get("total_count", 0) > 0:
        frequency_text = (
            f"历史共出现 {frequency['total_count']} 次；"
            f"最近 7 天 {frequency['last_7_days']} 次；"
            f"平均停机 {frequency['avg_downtime_min']} 分钟；"
            f"涉及机台 {', '.join(frequency['affected_machines'])}。"
        )

    user_prompt = f"""【工人描述】
{request.description}

【机台编号】
{request.machine_id or '未提供'}

【知识库匹配文档】
{(matched_doc or '')[:800]}

【基础数据】
fault_code: {fault_info.get('fault_code')}
system: {fault_info.get('system')}
severity: {fault_info.get('severity')}
description: {fault_info.get('description')}
cause: {fault_info.get('cause')}
suggestion: {fault_info.get('suggestion')}
related_parts: {fault_info.get('related_parts')}
safety_notes: {fault_info.get('safety_notes')}
tools_needed: {fault_info.get('tools_needed')}

【历史频发分析】
{frequency_text}
"""

    llm_reply, usage = call_llm(system_prompt, user_prompt)
    if llm_reply.startswith("[LLM failed]") or llm_reply.startswith("[LLM timeout]") or llm_reply.startswith("[LLM exception]"):
        llm_reply = build_fallback_diagnosis_text(fault_info, frequency)
    diagnosis_sections = parse_diagnosis_sections(llm_reply, fault_info, frequency)
    priority_alert = build_priority_alert(fault_info, frequency)
    result = {
        "success": True,
        "fault_code": fault_code,
        "severity": normalize_text(fault_info.get("severity")),
        "system": normalize_text(fault_info.get("system")),
        "description": normalize_text(fault_info.get("description")),
        "user_description": request.description,
        "machine_id": request.machine_id,
        "operator": request.operator,
        "diagnosis": llm_reply,
        "diagnosis_sections": diagnosis_sections,
        "priority_alert": priority_alert,
        "basis": basis,
        "retrieval": {
            "distance": round(float(distance), 4),
            "source": "ChromaDB semantic retrieval",
        },
        "frequency": frequency,
        "llm_usage": usage,
        "timestamp": datetime.now().isoformat(),
    }
    wo = create_work_order(result)
    result["wo_id"] = wo["wo_id"]
    result["work_order_status"] = wo["status"]
    LATEST_DIAGNOSIS = result
    return result


@app.get("/query")
def query(fault_code: str = Query(..., description="故障代码，例如 E2045")):
    info = FAULT_DATA.get(fault_code.upper())
    if not info:
        raise HTTPException(status_code=404, detail=f"Fault code '{fault_code}' not found")
    return {"found": True, "data": info}


@app.get("/stats")
def stats():
    history_df = load_history_df()
    orders = load_work_orders()
    return {
        "knowledge_base": {
            "available": COLLECTION is not None,
            "count": COLLECTION.count() if COLLECTION else 0,
        },
        "fault_data_count": len(FAULT_DATA),
        "history_records": int(len(history_df)),
        "llm_configured": not API_KEY.startswith("sk-xxx"),
        "work_orders": work_order_summary(orders),
    }


@app.get("/health")
def health():
    return {
        "status": "healthy" if (COLLECTION and FAULT_DATA) else "degraded",
        "kb_connected": COLLECTION is not None,
        "data_loaded": len(FAULT_DATA) > 0,
        "llm_configured": not API_KEY.startswith("sk-xxx"),
    }


@app.get("/analytics/trends")
def analytics_trends(
    days: int = Query(30, ge=7, le=365, description="统计窗口天数"),
    machine_id: Optional[str] = Query(None, description="机台筛选"),
):
    return get_trend_analytics(days=days, machine_id=machine_id)


@app.get("/analytics/records")
def analytics_records(
    days: int = Query(30, ge=7, le=365),
    machine_id: Optional[str] = Query(None),
    fault_code: Optional[str] = Query(None),
    limit: int = Query(20, ge=5, le=100),
):
    return get_records_payload(days=days, machine_id=machine_id, fault_code=fault_code, limit=limit)


@app.get("/diagnosis/latest")
def latest_diagnosis(wo_id: Optional[str] = Query(None, description="指定工单号回查")):
    if wo_id:
        for order in load_work_orders():
            if order.get("wo_id") == wo_id:
                return {
                    "success": bool(order.get("fault_code")),
                    "wo_id": order.get("wo_id"),
                    "work_order_status": order.get("status"),
                    "fault_code": order.get("fault_code"),
                    "severity": order.get("severity"),
                    "system": order.get("system"),
                    "description": order.get("description"),
                    "diagnosis": order.get("diagnosis"),
                    "diagnosis_sections": order.get("diagnosis_sections"),
                    "priority_alert": order.get("priority_alert"),
                    "basis": order.get("basis"),
                    "frequency": order.get("frequency"),
                    "retrieval": order.get("retrieval"),
                    "message": order.get("message"),
                    "hint": order.get("hint"),
                    "timestamp": order.get("created_at"),
                }
        raise HTTPException(status_code=404, detail=f"Work order '{wo_id}' not found")
    if not LATEST_DIAGNOSIS:
        raise HTTPException(status_code=404, detail="No diagnosis yet")
    return LATEST_DIAGNOSIS


def get_machine_options_from_orders(orders: list[dict]) -> list[str]:
    return sorted({str(o.get("machine_id") or "") for o in orders if o.get("machine_id")})


@app.get("/api/work-orders")
def list_work_orders(
    status: Optional[str] = Query(None, description="工单状态筛选"),
    machine_id: Optional[str] = Query(None, description="机台筛选"),
    operator: Optional[str] = Query(None, description="报修人筛选"),
    fault_code: Optional[str] = Query(None, description="故障代码筛选"),
    limit: int = Query(50, ge=1, le=200),
):
    orders = load_work_orders()
    filtered = orders
    if status:
        filtered = [o for o in filtered if o.get("status") == status]
    if machine_id:
        filtered = [o for o in filtered if o.get("machine_id") == machine_id]
    if operator:
        filtered = [o for o in filtered if o.get("operator") == operator]
    if fault_code:
        filtered = [o for o in filtered if str(o.get("fault_code") or "").upper() == fault_code.upper()]

    summary = work_order_summary(orders)
    return {
        "summary": summary,
        "filters": {"status": status, "machine_id": machine_id, "operator": operator, "fault_code": fault_code, "limit": limit},
        "status_options": VALID_WO_STATUSES,
        "machine_options": get_machine_options_from_orders(orders),
        "operator_options": sorted({str(o.get("operator") or "") for o in orders if o.get("operator")}),
        "total": len(filtered),
        "orders": filtered[:limit],
    }


@app.get("/api/work-orders/{wo_id}")
def get_work_order(wo_id: str):
    for order in load_work_orders():
        if order.get("wo_id") == wo_id:
            return {"found": True, "order": order}
    raise HTTPException(status_code=404, detail=f"Work order '{wo_id}' not found")


@app.patch("/api/work-orders/{wo_id}")
def patch_work_order(wo_id: str, body: WorkOrderUpdate):
    if body.status not in VALID_WO_STATUSES:
        raise HTTPException(status_code=400, detail=f"非法状态，允许：{', '.join(VALID_WO_STATUSES)}")
    updated = update_work_order_status(wo_id, body.status)
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Work order '{wo_id}' not found")
    return {"success": True, "order": updated}


@app.get("/api/catalog")
def catalog(q: Optional[str] = Query(None, description="按代码/系统/关键词搜索")):
    items = []
    for code, info in FAULT_DATA.items():
        card = {
            "fault_code": info.get("fault_code"),
            "system": info.get("system"),
            "severity": info.get("severity"),
            "description": info.get("description"),
            "cause": info.get("cause"),
            "suggestion": info.get("suggestion"),
            "related_parts": info.get("related_parts"),
            "safety_notes": info.get("safety_notes"),
            "tools_needed": info.get("tools_needed"),
        }
        items.append(card)

    if q:
        needle = q.strip().lower()
        items = [item for item in items if needle in str(item.get("fault_code") or "").lower()
                 or needle in str(item.get("system") or "").lower()
                 or needle in str(item.get("description") or "").lower()
                 or needle in str(item.get("cause") or "").lower()
                 or needle in str(item.get("suggestion") or "").lower()]

    severity_count = {"高": 0, "中": 0, "低": 0}
    for item in items:
        sev = str(item.get("severity") or "").strip()
        if sev in severity_count:
            severity_count[sev] += 1

    return {
        "total": len(items),
        "severity_count": severity_count,
        "items": items,
    }


@app.get("/dashboard", include_in_schema=False)
def dashboard():
    return FileResponse(DASHBOARD_FILE)


@app.get("/result", include_in_schema=False)
def result_page():
    return FileResponse(RESULT_FILE)


@app.get("/", include_in_schema=False)
def frontend():
    return FileResponse(INDEX_FILE)


@app.get("/work-orders", include_in_schema=False)
def work_orders_page():
    return FileResponse(WORK_ORDERS_PAGE)


@app.get("/catalog", include_in_schema=False)
def catalog_page():
    return FileResponse(CATALOG_PAGE)
