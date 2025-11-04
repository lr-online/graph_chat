# GraphChat Development Roadmap

This document outlines the strategic vision for GraphChat and the phased development plan to achieve it.

## 1. Project Vision

Our ultimate vision for GraphChat is to create an **intelligent, self-organizing knowledge graph assistant**. It transcends traditional linear chat by transforming conversations into an interactive, explorable mind map. The graph not only visualizes the dialogue but also actively assists the user by revealing patterns, summarizing complex topics, and predicting information needs through sophisticated AI and attention-tracking mechanisms.

## 2. Current Status (As of Q4 2025)

We have successfully completed a foundational architectural overhaul, establishing a robust and scalable platform for future development.

- **Full UUID Migration**: The entire application stack (database, backend, frontend) now uses UUIDs as primary identifiers, ensuring data integrity and scalability.
- **Stable Core Loop**: The core user interaction loop—from message input to AI response and real-time graph updates via WebSockets—is stable and reliable.
- **Data Models Ready**: The necessary data models for nodes, edges, and attention tracking are in place, ready to support advanced features.

With this solid foundation, we are now poised to build the key features that will bring our vision to life.

## 3. Development Phases

We will approach the next stage of development in three distinct, sequential phases. This allows us to deliver value incrementally and build upon a solid base at each step.

---

### **Phase 1: Attention Heatmap — Visualizing Focus**

- **Objective**: To provide users with an intuitive, visual representation of their attention distribution across the knowledge graph.
- **Rationale**: This feature delivers immediate value by making the abstract concept of "attention" tangible. It's the first step in demonstrating the graph's intelligence and provides a powerful tool for users to understand their own cognitive focus. It has a high impact-to-effort ratio.
- **Core Technical Concept**: We will create a dedicated backend API endpoint that aggregates user attention weights from the database. The frontend will fetch this data and dynamically map the weight of each node to a color gradient (e.g., blue for cold, red for hot) within the D3.js visualization, instantly revealing the "hot spots" in the user's knowledge graph.
- **Key Milestones**:
    - [ ] **Backend**: Create `GET /api/v1/attention/heatmap` endpoint to return node IDs and their corresponding attention weights.
    - [ ] **Frontend**: Implement a UI control (e.g., a toggle switch) to activate "Heatmap Mode".
    - [ ] **Frontend**: Fetch data from the new heatmap endpoint upon activation.
    - [ ] **Frontend**: Integrate the weight data into the `GraphVisualization` component to dynamically style nodes based on their attention scores.
    - [ ] **Frontend**: Design and implement a clear legend to explain the color-to-weight mapping.

---

### **Phase 2: Graph Replay View — Reliving the Journey**

- **Objective**: To enable users to review the evolution of their knowledge graph over time through an interactive, time-based playback interface.
- **Rationale**: Linear conversations lose context over time. A replay view transforms the static graph into a dynamic story, allowing users to retrace their thought processes, understand how ideas connected, and rediscover insights. This feature fundamentally enhances the graph's utility as a long-term knowledge repository.
- **Core Technical Concept**: A new backend API will serve time-stamped graph "events" (node/edge creation). The frontend will feature a timeline slider. As the user drags the slider, the frontend will filter and render only the graph elements that existed at the selected point in time, creating a seamless playback experience of the graph's construction.
- **Key Milestones**:
    - [ ] **Backend**: Design and implement a `GET /api/v1/graph/replay` endpoint that returns a chronological sequence of graph events within a given timeframe.
    - [ ] **Frontend**: Design and implement a "Replay Mode" UI, including a prominent timeline slider component.
    - [ ] **Frontend**: When the slider's value changes, fetch the relevant historical graph state or events.
    - [ ] **Frontend**: Update the `GraphVisualization` component to render only the nodes and edges that exist up to the selected timestamp.
    - [ ] **(Optional)**: Integrate attention data to highlight "key moments" on the timeline.

---

### **Phase 3: AI-Powered Self-Organization — The Intelligent Graph**

- **Objective**: To empower the graph with the ability to autonomously understand, structure, and summarize the knowledge it contains, proactively assisting the user.
- **Rationale**: This is the core of the GraphChat vision. It elevates the tool from a passive visualization aid to an active intellectual partner. By automatically clustering related ideas and summarizing complex branches, the AI handles the cognitive overhead of organization, freeing the user to focus on creativity and exploration.
- **Core Technical Concept**: We will leverage Natural Language Processing (NLP) models. First, we'll use embedding models (like Sentence Transformers) to convert node content into numerical vectors. Then, we'll apply clustering algorithms (like K-Means) to these vectors to identify semantic groups. For summarization, we will feed the content of a cluster or a long branch to a Large Language Model (LLM) with a specific prompt to generate a concise summary node. These operations will be triggered asynchronously by backend events.
- **Key Milestones**:
    - [ ] **Backend**: Integrate a sentence-embedding model to generate vectors for each node.
    - [ ] **Backend**: Implement an asynchronous task queue to run clustering and summarization jobs without blocking the main application.
    - [ ] **Backend**: Develop the core logic for topic clustering based on vector similarity and create `topic_node`s.
    - [ ] **Backend**: Develop the core logic for branch summarization by calling an LLM and creating `summary_node`s.
    - [ ] **Frontend**: Design and implement distinct visual styles for AI-generated nodes (`topic_node`, `summary_node`, etc.) to differentiate them from user-created nodes.
    - [ ] **Frontend**: Ensure the graph layout dynamically and gracefully adjusts when these new organizational nodes are added.
