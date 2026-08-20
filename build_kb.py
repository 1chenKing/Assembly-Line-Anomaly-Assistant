import os
import sys
import requests
import chromadb
from dotenv import load_dotenv

load_dotenv()
API_KEY = os.getenv("QWEN_API_KEY", "sk-xxx")
EMBEDDING_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1/embeddings"
EMBEDDING_MODEL = "text-embedding-v2"
#Chroma数据库文件
DOC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "maintenance_docs")
CHROMA_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "chroma_data")
COLLECTION_NAME = "fault_assistant_kb"
if API_KEY.startswith("sk-xxx"):
    print("API Key 未配置！请在.env 文件中设置 QWEN_API_KEY")


def get_qwen_embedding(text, model=EMBEDDING_MODEL):
    """调用通义千问 Embedding API，把一段文字转成向量"""
    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "Content-Type": "application/json"
    }
    body = {"model": model, "input": text}
    response = requests.post(EMBEDDING_URL, headers=headers, json=body, timeout=30)
    data = response.json()
    return data["data"][0]["embedding"]

#embedding函数
class QwenEmbeddingFunction:
    """让 ChromaDB 使用通义千问的 Embedding API"""
    def name(self):
        return "qwen-embedding-v2"
    def _embed(self, texts):
        if isinstance(texts, str):
            texts = [texts]
        return [get_qwen_embedding(t) for t in texts]

    def __call__(self, input):
        return self._embed(input)
    def embed_query(self, input):
        return self._embed(input)
    def embed_documents(self, input):
        return self._embed(input)


def load_docs(doc_dir=DOC_DIR):
    """
    读取知识文档目录，返回 [(文档信息, 文档内容), ...]
    文件名约定：E2045_冲压机主轴电机过热.txt
      → fault_code 从文件名第一个下划线前提取
      → 严重程度/系统从文档内容里解析（文档里有【严重程度】行）
    """
    docs = []
    for filename in sorted(os.listdir(doc_dir)):
        if not filename.endswith(".txt"):
            continue

        filepath = os.path.join(doc_dir, filename)
        with open(filepath, "r", encoding="utf-8") as f:
            content = f.read().strip()
        # 从文件名解析故障代码
        fault_code = filename.split("_")[0]
        # 从文档内容解析严重程度和系统
        severity = "未知"
        system = "未知"
        for line in content.split("\n"):
            if line.startswith("【严重程度】"):
                severity = line.replace("【严重程度】", "").strip()
            if line.startswith("【所属系统】"):
                system = line.replace("【所属系统】", "").strip()
        docs.append({
            "fault_code": fault_code,
            "system": system,
            "severity": severity,
            "filename": filename,
            "content": content,
        })

    print(f"📄 读取了 {len(docs)} 篇知识文档:")
    for d in docs:
        print(f"   {d['fault_code']} [{d['system']}/{d['severity']}] {d['filename']}")
    return docs


def chunk_doc(content, chunk_size=400, overlap=70):
    """
    把一篇文档切成多个 chunk（第 2 周学的滑动窗口切分）
    文档普遍 300-500 字，大部分一篇就是一个 chunk；
    但如果文档较长，就切成多个，用滑动窗口保留重叠，避免关键信息被切断。
    """
    content = content.strip()
    if len(content) <= chunk_size:
        return [content]

    chunks = []
    start = 0
    while start < len(content):
        end = min(start + chunk_size, len(content))
        chunks.append(content[start:end])
        if end >= len(content):
            break
        # 窗口向前滑动（保留 overlap 字符重叠）
        start = end - overlap
    return chunks


def build_knowledge_base(docs):
    """把文档向量化并存入 ChromaDB"""
    client = chromadb.PersistentClient(path=CHROMA_PATH)
    ef = QwenEmbeddingFunction()

    # 如果集合已存在，先删除再重建（每次运行都是最新数据）
    try:
        client.delete_collection(COLLECTION_NAME)
        print("🗑️  已删除旧的知识库")
    except Exception:
        pass

    collection = client.create_collection(
        name=COLLECTION_NAME,
        embedding_function=ef,
        metadata={"description": "汽车装配线故障维修知识库"}
    )
    # 逐篇切分并入库
    all_ids, all_chunks, all_metadatas = [], [], []
    for doc in docs:
        chunks = chunk_doc(doc["content"])
        for i, chunk in enumerate(chunks):
            all_ids.append(f"{doc['fault_code']}_{i}")
            all_chunks.append(chunk)
            # metadata 里存故障代码——检索时靠它定位到具体故障
            all_metadatas.append({
                "fault_code": doc["fault_code"],
                "system": doc["system"],
                "severity": doc["severity"],
                "source": doc["filename"],
            })

    print(f"📡 正在向量化 {len(all_chunks)} 个 chunks...")
    print(f"   这需要调用 {len(all_chunks)} 次 Embedding API，请耐心等待~")

    collection.add(ids=all_ids, documents=all_chunks, metadatas=all_metadatas)

    print(f"✅ 知识库构建完成！共 {collection.count()} 条记录")
    return collection



if __name__ == "__main__":
    print("=" * 60)
    print("构建「装配线故障维修知识库」")
    print("=" * 60)
    # Step 1：读取文档
    docs = load_docs()
    if not docs:
        print("\n❌ 没找到知识文档！")
        print(f"   请先把 10 篇 txt 放到:\n   {DOC_DIR}")
        sys.exit(1)

    # Step 2 & 3：切分 + 向量化入库
    collection = build_knowledge_base(docs)

    print(f"\n🎉 知识库就绪！数据保存在: {CHROMA_PATH}")
    print("   下一步运行 search_test.py 测试检索效果")
