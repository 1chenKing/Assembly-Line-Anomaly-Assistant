```mermaid
flowchart TB
    subgraph 工人端["👷 工人端"]
        A["工人<br/>报障台 / Dify 聊天框"]
        A2["报障台<br/>说现象→生成处置单"]
        A3["工单跟踪 / 故障字典"]
    end

    subgraph 云端["☁️ Dify 云端（cloud.dify.ai）"]
        B["开始节点<br/>(接收用户输入)"]
        C["LLM 节点<br/>(意图识别)"]
        D["HTTP 请求节点<br/>(调用你的 API)"]
        E["条件分支<br/>(判断 API 是否成功)"]
        F["LLM 节点<br/>(汇总回复)"]
    end

    subgraph 你的电脑["💻 你的电脑（ngrok 内网穿透）"]
        G["FastAPI 服务<br/>main.py"]
        H[("ChromaDB<br/>维修知识库<br/>10 篇知识文档")]
        I[("fault_knowledge.csv<br/>10 种故障基础数据")]
        J["Pandas 分析<br/>fault_records.csv<br/>50 条历史故障记录"]
        L[("work_orders.json<br/>报修工单")]
    end

    K["🤖 通义千问<br/>Embedding + LLM"]

    A --> A2
    A2 --> B --> C --> D --> E
    E -->|"success == true"| F --> A
    E -->|"success == false"| A
    D <-->|"HTTPS（ngrok 隧道）"| G
    G <--> H
    G <--> I
    G --> J
    G --> L
    G <-->|"API 调用"| K
    H <-->|"向量化/检索"| K
    L --> A3
```
