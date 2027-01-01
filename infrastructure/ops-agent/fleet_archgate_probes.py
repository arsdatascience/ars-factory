#!/usr/bin/env python3
"""Pillar H (Runtime Topology, Zero-Trust, Bulkhead, Cgroups/Swap & DR) and
Pillar G (Fleet Multi-DB Read-Only PostgreSQL/TimescaleDB Integrity & RLS) probes
for ars-ops-agent.

Strict guarantees:
- shell=False for every subprocess invocation
- Never logs or returns passwords, tokens, DSNs, or customer row data
- All PostgreSQL inspections run inside BEGIN TRANSACTION READ ONLY with
  SET LOCAL statement_timeout = '8000ms' against catalog metadata only
"""
from __future__ import annotations

import collections
import glob
import json
import re
import subprocess
import threading
import time
from datetime import datetime, timezone
from typing import Any

CANONICAL_SLUGS = (
    "tempo-agro",
    "legalpro-360",
    "contdigital",
    "sistema-insight",
    "aios-ars-matraix",
    "colibri-hub",
    "ars-factory",
    "cidade-do-agro",
    "nadia-project-manager",
    "gestao-de-marketing",
    "edital-reader",
)

PRIMARY_DB_CONTAINERS: dict[str, str | None] = {
    "tempo-agro": "euugx1qb7ubgu5iejpwsteb7",
    "sistema-insight": "irudk2qrr5uwyaem2kwdrp4k",
    "legalpro-360": "dtxp5g8el5gllrzvmk6r1s8f",
    "contdigital": "6imgkypmu2f5hzkc0ignk6xe",
    "aios-ars-matraix": "casv4rh5nreeirfe4rfpg3qp",
    "colibri-hub": "colibri-postgres-wqvnurr2todmysvm1fqpq6vm",
    "ars-factory": "twsokwifhat66vhk477zcw9r",
    "cidade-do-agro": "6tgg8emdqhtgf4ac4etemimw",
    "nadia-project-manager": "postgres-4ikjersp4ihorgprqbwcplra-20261208T035844",
    "gestao-de-marketing": "l0ne8d22sgqs92dzw51s6tjx",
    "edital-reader": None,
}

# Infrastructure agents legitimately requiring docker.sock / elevated inspection
INFRA_PRIV_ALLOWLIST = (
    "coolify-proxy",
    "coolify-sentinel",
    "promtail",
    "cadvisor",
    "node-exporter",
    "aios-falco-ebpf",
    "aios-docker-guard-proxy",
    "coolify-helper",
)

DATA_ENGINE_KEYWORDS = (
    "postgres",
    "timescale",
    "redis",
    "neo4j",
    "qdrant",
    "minio",
    "silo",
    "emqx",
)

_CACHE_TTL_SEC = 15.0
_CACHE_LOCK = threading.Lock()
_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _map_container_to_slug(name: str, labels: dict[str, str]) -> tuple[str | None, bool]:
    """Return (canonical_slug, is_orphan_standalone)."""
    proj = (labels.get("coolify.projectName") or "").strip().lower()
    comp = (labels.get("com.docker.compose.project") or "").strip().lower()
    n = name.lower()

    if proj == "tempo-agro" or comp == "tempo-agro":
        return "tempo-agro", False
    if proj in ("legalpro-360", "legalpro-eveo-production", "legalpro-eveo-staging") or comp in (
        "legalpro-eveo-production",
        "legalpro-eveo-staging",
        "legalpro-tunnel-frontend",
    ):
        return "legalpro-360", False
    if proj == "contdigital" or comp in ("contdigital", "contdigital-staging-runtime"):
        return "contdigital", False
    if proj == "sistema-insight" or comp == "research-ext-staging":
        return "sistema-insight", False
    if proj == "aios-ars-matraix" or comp == "archgate-falco":
        return "aios-ars-matraix", False
    if proj == "colibri-hub" or comp == "colibri-hub":
        return "colibri-hub", False
    if proj == "ars-factory" or comp == "ha" or n == "contdigital-web-blackbox":
        return "ars-factory", False
    if proj in ("cidade do agro", "cidade-do-agro") or comp == "cidade-do-agro":
        return "cidade-do-agro", False
    if proj == "nadia-project-manager":
        return "nadia-project-manager", False
    if proj == "gestao-de-marketing":
        return "gestao-de-marketing", False
    if proj == "edital-reader":
        return "edital-reader", False

    # Standalone orphan mapping to owning business system
    if n.startswith("agro-goes-"):
        return "tempo-agro", True
    if n.startswith("legalpro-"):
        return "legalpro-360", True
    if n.startswith(("insight-", "research-ext-", "validation-")):
        return "sistema-insight", True
    if n.startswith("aios-preview"):
        return "aios-ars-matraix", True

    return None, False


def _is_infra_agent(name: str, res_name: str, img: str) -> bool:
    hay = f"{name} {res_name} {img}".lower()
    if any(tok in hay for tok in INFRA_PRIV_ALLOWLIST):
        return True
    # Coolify ephemeral helper UUID containers
    if "coollabsio/coolify-helper" in img.lower():
        return True
    return False


def _collect_swap_by_container_prefix() -> dict[str, float]:
    swap_mib: dict[str, float] = collections.defaultdict(float)
    for status_path in glob.glob("/proc/[0-9]*/status"):
        try:
            pid = status_path.split("/")[2]
            with open(status_path, "r", encoding="utf-8", errors="ignore") as f:
                txt = f.read()
            m = re.search(r"^VmSwap:\s+(\d+)\s+kB", txt, re.M)
            if not m:
                continue
            kb = int(m.group(1))
            if kb <= 0:
                continue
            with open(f"/proc/{pid}/cgroup", "r", encoding="utf-8", errors="ignore") as cf:
                cg = cf.read()
            cm = re.search(r"docker[-/]([0-9a-f]{12,64})", cg)
            if cm:
                swap_mib[cm.group(1)[:12]] += kb / 1024.0
        except OSError:
            continue
    return swap_mib


def _collect_volume_sizes_mb() -> dict[str, int]:
    out: dict[str, int] = {}
    try:
        entries = glob.glob("/var/lib/docker/volumes/*")
        if not entries:
            return out
        res = subprocess.run(
            ["du", "-sm", *entries],
            capture_output=True,
            text=True,
            timeout=25,
            shell=False,
            check=False,
        )
        for line in res.stdout.splitlines():
            parts = line.split(None, 1)
            if len(parts) == 2 and parts[0].isdigit():
                out[parts[1].rsplit("/", 1)[-1]] = int(parts[0])
    except Exception:
        pass
    return out


def _collect_restic_backed_up_containers() -> set[str]:
    covered: set[str] = set()
    try:
        with open("/var/log/restic-backup.log", "r", encoding="utf-8", errors="ignore") as f:
            tail = f.read()[-120000:]
        # Match lines like: [OK] pg_<container>.sql or [OK] neo4j_<container>.tar
        for m in re.finditer(r"\[OK\]\s+(?:pg|neo4j)_([^\s:]+?)\.(?:sql|tar)", tail):
            covered.add(m.group(1).strip())
    except OSError:
        pass
    return covered


def _collect_whitebox_prometheus_jobs() -> set[str]:
    covered: set[str] = set()
    try:
        with open("/opt/ars-factory/monitoring/prometheus/prometheus.yml", "r", encoding="utf-8", errors="ignore") as f:
            yml = f.read()
        for m in re.finditer(r"^\s*-\s*job_name:\s*['\"]?([^'\"\n#]+)", yml, re.M):
            jn = m.group(1).strip().lower()
            if jn.startswith("probe-") or "blackbox" in jn or jn in (
                "prometheus",
                "node-exporter",
                "cadvisor",
                "traefik",
                "contdigital-web-probe",
            ):
                continue
            if "ars-factory" in jn:
                covered.add("ars-factory")
            elif "aios" in jn or "archgate" in jn or "matraix" in jn:
                covered.add("aios-ars-matraix")
            else:
                for slug in CANONICAL_SLUGS:
                    if slug in jn:
                        covered.add(slug)
    except OSError:
        pass
    return covered


def _is_global_sslip_block_active() -> bool:
    try:
        with open("/data/coolify/proxy/dynamic/sslip-global-block.yaml", "r", encoding="utf-8", errors="ignore") as f:
            txt = f.read()
        if "HostRegexp" in txt and "sslip" in txt:
            m = re.search(r"priority:\s*(\d+)", txt)
            if m and int(m.group(1)) >= 10000:
                return True
    except OSError:
        pass
    return False


def _collect_dmz_bulkhead_networks() -> set[str]:
    out: set[str] = set()
    try:
        res = subprocess.run(
            ["docker", "network", "ls", "--format", "{{.Name}}"],
            capture_output=True,
            text=True,
            timeout=10,
            shell=False,
            check=False,
        )
        names = [x.strip() for x in res.stdout.splitlines() if x.strip()]
        if not names:
            return out
        insp = subprocess.run(
            ["docker", "network", "inspect", *names],
            capture_output=True,
            text=True,
            timeout=15,
            shell=False,
            check=False,
        )
        for net in json.loads(insp.stdout or "[]"):
            labels = net.get("Labels") or {}
            name = str(net.get("Name") or "")
            if labels.get("ars.dmz.bulkhead") == "true" or (
                name.startswith("colibri-dmz-") and bool(net.get("Internal"))
            ):
                out.add(name)
    except Exception:
        pass
    return out


def audit_pillar_h_runtime() -> dict[str, Any]:
    with _CACHE_LOCK:
        cached = _CACHE.get("pillar_h")
        if cached and (time.monotonic() - cached[0]) < _CACHE_TTL_SEC:
            return cached[1]

    ps_res = subprocess.run(
        ["docker", "ps", "-aq"],
        capture_output=True,
        text=True,
        timeout=15,
        shell=False,
        check=True,
    )
    cids = [x.strip() for x in ps_res.stdout.splitlines() if x.strip()]
    containers: list[dict[str, Any]] = []
    if cids:
        insp_res = subprocess.run(
            ["docker", "inspect", *cids],
            capture_output=True,
            text=True,
            timeout=25,
            shell=False,
            check=True,
        )
        containers = json.loads(insp_res.stdout)

    swap_by_prefix = _collect_swap_by_container_prefix()
    vol_sizes_mb = _collect_volume_sizes_mb()
    restic_covered = _collect_restic_backed_up_containers()
    whitebox_jobs = _collect_whitebox_prometheus_jobs()
    global_sslip_blocked = _is_global_sslip_block_active()
    dmz_bulkhead_nets = _collect_dmz_bulkhead_networks()

    # Map networks -> set of canonical slugs
    net_to_slugs: dict[str, set[str]] = collections.defaultdict(set)
    grouped: dict[str, list[tuple[dict[str, Any], bool]]] = {s: [] for s in CANONICAL_SLUGS}

    for c in containers:
        name = c["Name"].lstrip("/")
        labels = c.get("Config", {}).get("Labels") or {}
        slug, is_orphan = _map_container_to_slug(name, labels)
        if not slug:
            continue
        grouped[slug].append((c, is_orphan))
        nets = (c.get("NetworkSettings", {}).get("Networks") or {}).keys()
        for net in nets:
            net_to_slugs[net].add(slug)

    systems_out: dict[str, Any] = {}
    for slug in CANONICAL_SLUGS:
        items = grouped[slug]
        findings: list[dict[str, Any]] = []
        penalty = 0

        prod_count = 0
        stg_count = 0
        orphan_names: list[str] = []
        unhealthy_names: list[str] = []
        no_cpu_limit = 0
        no_mem_limit = 0
        no_healthcheck = 0
        sslip_data_routers: list[str] = []
        sslip_app_routers: list[str] = []
        public_data_ports: list[str] = []
        public_app_ports: list[str] = []
        docker_sock_workloads: list[str] = []
        privileged_workloads: list[str] = []
        swap_mib = 0.0
        seen_vols: dict[str, int] = {}
        db_engines: set[str] = set()
        shared_nets: set[str] = set()
        colibri_cross_nets: list[str] = []
        uncovered_big_vols: list[str] = []
        hot_neo4j_count = 0
        big_minio_gb = 0.0
        big_db_gb = 0.0

        has_insight_s3_backup = slug == "sistema-insight" and any(
            "insight-s3-backup" in c["Name"].lower() for c, _ in items
        )

        for c, is_orphan in items:
            cid12 = c["Id"][:12]
            name = c["Name"].lstrip("/")
            cfg = c.get("Config") or {}
            hc = c.get("HostConfig") or {}
            st = c.get("State") or {}
            labels = cfg.get("Labels") or {}
            img = str(cfg.get("Image") or "")
            res_name = str(labels.get("coolify.resourceName") or labels.get("coolify.serviceName") or name)
            env_name = str(labels.get("coolify.environmentName") or "").lower()
            hay = f"{name} {res_name} {img}".lower()

            if env_name == "staging":
                stg_count += 1
            else:
                prod_count += 1
            if is_orphan:
                orphan_names.append(name)

            swap_mib += swap_by_prefix.get(cid12, 0.0)

            status = st.get("Status", "")
            health = (st.get("Health") or {}).get("Status", "")
            if status != "running" or health == "unhealthy":
                unhealthy_names.append(f"{name}({status}/{health or 'no-hc'})")

            is_data = any(k in hay for k in ("postgres", "timescale", "redis", "neo4j", "qdrant", "minio", "silo"))
            for eng in DATA_ENGINE_KEYWORDS:
                if eng in hay:
                    db_engines.add("postgres" if eng == "timescale" else ("minio" if eng == "silo" else eng))
            if "neo4j" in hay:
                hot_neo4j_count += 1

            # Cgroups & healthcheck
            if not hc.get("NanoCpus") and not hc.get("CpuQuota"):
                no_cpu_limit += 1
            if not hc.get("Memory"):
                no_mem_limit += 1
            if not (cfg.get("Healthcheck") or {}).get("Test"):
                no_healthcheck += 1

            # Traefik sslip.io exposures
            for lk, lv in labels.items():
                if lk.startswith("traefik.http.routers.") and lk.endswith(".rule") and "sslip.io" in lv:
                    if is_data:
                        sslip_data_routers.append(f"{res_name}: {lv[:90]}")
                    else:
                        sslip_app_routers.append(f"{res_name}: {lv[:90]}")

            # Host port bindings on 0.0.0.0 / ::
            ports = (c.get("NetworkSettings") or {}).get("Ports") or {}
            for cp, binds in ports.items():
                if not binds:
                    continue
                for b in binds:
                    hip = b.get("HostIp", "")
                    hp = b.get("HostPort", "")
                    if hip in ("0.0.0.0", "::", ""):
                        desc = f"{res_name}:{hp}->{cp}"
                        if is_data:
                            public_data_ports.append(desc)
                        else:
                            public_app_ports.append(desc)

            # Privileges & docker.sock
            if not _is_infra_agent(name, res_name, img):
                if hc.get("Privileged"):
                    privileged_workloads.append(name)
                for m in c.get("Mounts") or []:
                    if "docker.sock" in str(m.get("Source") or ""):
                        docker_sock_workloads.append(name)

            # Shared Docker networks (ignore isolated internal DMZ bulkhead bridges)
            for net in (c.get("NetworkSettings", {}).get("Networks") or {}).keys():
                if net in dmz_bulkhead_nets:
                    continue
                if len(net_to_slugs[net]) > 2:
                    shared_nets.add(net)
                if slug == "colibri-hub" and any(o != "colibri-hub" and o != "ars-factory" for o in net_to_slugs[net]):
                    if net not in colibri_cross_nets:
                        colibri_cross_nets.append(net)

            # Volume footprint & DR coverage
            is_pg_or_neo = any(k in hay for k in ("postgres", "timescale", "neo4j"))
            for m in c.get("Mounts") or []:
                if m.get("Type") != "volume" or not m.get("Name"):
                    continue
                vname = m["Name"]
                sz_mb = vol_sizes_mb.get(vname, 0)
                seen_vols[vname] = max(seen_vols.get(vname, 0), sz_mb)
                if sz_mb >= 500 and not is_pg_or_neo:
                    if ("minio" in hay or "silo" in hay) and has_insight_s3_backup:
                        continue
                    uncovered_big_vols.append(f"{vname}({sz_mb / 1024:.1f}G)")
                if ("minio" in hay or "silo" in hay) and sz_mb >= 20480:
                    big_minio_gb = max(big_minio_gb, sz_mb / 1024.0)
                if ("postgres" in hay or "timescale" in hay) and sz_mb >= 102400:
                    big_db_gb = max(big_db_gb, sz_mb / 1024.0)

        vol_gib = round(sum(seen_vols.values()) / 1024.0, 2)
        uncovered_big_vols = sorted(set(uncovered_big_vols))

        # H1: Zero-Trust Bypass
        if public_data_ports or (sslip_data_routers and not global_sslip_blocked):
            findings.append({
                "ruleId": "H1-ZERO-TRUST-BYPASS",
                "severity": "BLOCKER",
                "title": "Banco/Storage exposto via sslip.io ou porta pública",
                "detail": f"{len(sslip_data_routers)} router(s) sslip.io de dados e {len(public_data_ports)} porta(s) públicas.",
                "penalty": 25,
                "resource": (sslip_data_routers + public_data_ports)[0][:120],
            })
            penalty += 25
        elif public_app_ports or (sslip_app_routers and not global_sslip_blocked):
            findings.append({
                "ruleId": "H1-ZERO-TRUST-BYPASS",
                "severity": "WARNING",
                "title": "Aplicação com rota sslip.io ou porta host exposta",
                "detail": f"{len(sslip_app_routers)} router(s) sslip.io e {len(public_app_ports)} porta(s) 0.0.0.0.",
                "penalty": 8,
                "resource": (sslip_app_routers + public_app_ports)[0][:120],
            })
            penalty += 8
        elif (sslip_data_routers or sslip_app_routers) and global_sslip_blocked:
            findings.append({
                "ruleId": "H1-ZERO-TRUST-BYPASS",
                "severity": "INFO",
                "title": "Labels sslip.io residuais bloqueadas na borda Traefik (403)",
                "detail": f"{len(sslip_data_routers) + len(sslip_app_routers)} label(s) residual(is) neutralizada(s) por sslip-global-block.yaml (priority 20000).",
                "penalty": 0,
                "resource": (sslip_data_routers + sslip_app_routers)[0][:120],
            })

        # H2: Network Bulkhead
        if slug == "colibri-hub" and colibri_cross_nets:
            findings.append({
                "ruleId": "H2-NETWORK-BULKHEAD",
                "severity": "BLOCKER",
                "title": "Quebra de Air-Gap: Colibri conectado a redes de negócio",
                "detail": f"Redes cruzadas detectadas: {', '.join(sorted(colibri_cross_nets))}.",
                "penalty": 20,
                "resource": colibri_cross_nets[0],
            })
            penalty += 20
        elif "coolify" in shared_nets or (prod_count > 0 and stg_count > 0):
            reasons = []
            if "coolify" in shared_nets:
                reasons.append("bridge plana 'coolify' compartilhada (>2 sistemas)")
            if prod_count > 0 and stg_count > 0:
                reasons.append(f"production ({prod_count}) e staging ({stg_count}) no mesmo host")
            findings.append({
                "ruleId": "H2-NETWORK-BULKHEAD",
                "severity": "WARNING",
                "title": "Isolamento Leste-Oeste / Bulkhead incompleto",
                "detail": "; ".join(reasons),
                "penalty": 8,
                "resource": slug,
            })
            penalty += 8

        # H3: Privilege & docker.sock
        if docker_sock_workloads or privileged_workloads:
            bad = sorted(set(docker_sock_workloads + privileged_workloads))
            findings.append({
                "ruleId": "H3-PRIVILEGE-AND-SOCK",
                "severity": "BLOCKER",
                "title": "Workload com docker.sock ou modo Privileged",
                "detail": f"Containers fora da allowlist de infra: {', '.join(bad[:5])}.",
                "penalty": 25,
                "resource": bad[0],
            })
            penalty += 25

        # H4: Cgroup, Swap & Healthcheck Governance
        if unhealthy_names:
            findings.append({
                "ruleId": "H4-CGROUP-SWAP-GOVERNANCE",
                "severity": "BLOCKER",
                "title": "Container unhealthy, restarting ou parado",
                "detail": ", ".join(unhealthy_names[:4]),
                "penalty": 20,
                "resource": unhealthy_names[0],
            })
            penalty += 20

        h4_warns = 0
        if no_cpu_limit > 0:
            findings.append({
                "ruleId": "H4-CGROUP-SWAP-GOVERNANCE",
                "severity": "WARNING",
                "title": "Containers sem limite de CPU",
                "detail": f"{no_cpu_limit}/{len(items)} containers sem NanoCpus/CpuQuota.",
                "penalty": 6,
                "resource": slug,
            })
            h4_warns += 1
        if no_mem_limit > 0:
            findings.append({
                "ruleId": "H4-CGROUP-SWAP-GOVERNANCE",
                "severity": "WARNING",
                "title": "Containers sem limite de RAM",
                "detail": f"{no_mem_limit}/{len(items)} containers sem Memory limit.",
                "penalty": 6,
                "resource": slug,
            })
            h4_warns += 1
        if no_healthcheck > 0:
            findings.append({
                "ruleId": "H4-CGROUP-SWAP-GOVERNANCE",
                "severity": "WARNING",
                "title": "Containers sem HEALTHCHECK Docker",
                "detail": f"{no_healthcheck}/{len(items)} containers sem Healthcheck configurado.",
                "penalty": 6,
                "resource": slug,
            })
            h4_warns += 1
        if swap_mib >= 512.0:
            findings.append({
                "ruleId": "H4-CGROUP-SWAP-GOVERNANCE",
                "severity": "WARNING",
                "title": "Pressão elevada de Swap no sistema",
                "detail": f"{swap_mib:.0f} MiB paginados em Swap.",
                "penalty": 6,
                "resource": slug,
            })
            h4_warns += 1
        penalty += min(18, h4_warns * 6)

        # H5: Data Sprawl & DR Coverage
        if uncovered_big_vols:
            findings.append({
                "ruleId": "H5-DATA-SPRAWL-AND-DR",
                "severity": "BLOCKER",
                "title": "Volumes >= 500 MiB fora do backup Postgres/Neo4j",
                "detail": ", ".join(uncovered_big_vols[:4]),
                "penalty": 20,
                "resource": uncovered_big_vols[0],
            })
            penalty += 20
        sprawl_notes = []
        if len(db_engines) >= 3 and vol_gib < 2.0:
            sprawl_notes.append(f"{len(db_engines)} engines ({', '.join(sorted(db_engines))}) para apenas {vol_gib:.2f} GiB")
        if hot_neo4j_count > 0:
            sprawl_notes.append(f"{hot_neo4j_count} Neo4j via tar a quente")
        if big_minio_gb >= 20.0:
            sprawl_notes.append(f"MinIO local de {big_minio_gb:.1f} GiB (candidato R2)")
        if big_db_gb >= 100.0:
            sprawl_notes.append(f"DB único de {big_db_gb:.1f} GiB sem WAL/PITR")
        if sprawl_notes:
            findings.append({
                "ruleId": "H5-DATA-SPRAWL-AND-DR",
                "severity": "WARNING",
                "title": "Sprawl de dados ou melhoria de DR recomendada",
                "detail": "; ".join(sprawl_notes),
                "penalty": 8,
                "resource": slug,
            })
            penalty += 8

        # H6: White-box Observability & Orphan Standalone Containers
        has_whitebox = slug in whitebox_jobs
        if not has_whitebox:
            findings.append({
                "ruleId": "H6-WHITEBOX-OBS-AND-ORPHANS",
                "severity": "WARNING",
                "title": "Sem scrape white-box /metrics no Prometheus",
                "detail": "Monitorado apenas por probe black-box HTTP e cAdvisor.",
                "penalty": 6,
                "resource": slug,
            })
            penalty += 6
        if orphan_names:
            findings.append({
                "ruleId": "H6-WHITEBOX-OBS-AND-ORPHANS",
                "severity": "WARNING",
                "title": "Containers órfãos em standalone fora do projeto Coolify",
                "detail": ", ".join(orphan_names[:4]),
                "penalty": 6,
                "resource": orphan_names[0],
            })
            penalty += 6

        score_h = max(0, min(100, 100 - penalty))
        b_cnt = sum(1 for f in findings if f["severity"] == "BLOCKER")
        w_cnt = sum(1 for f in findings if f["severity"] == "WARNING")
        systems_out[slug] = {
            "systemSlug": slug,
            "scoreH": score_h,
            "blockerCount": b_cnt,
            "warningCount": w_cnt,
            "findings": findings,
            "metrics": {
                "containersTotal": len(items),
                "prodCount": prod_count,
                "stgCount": stg_count,
                "orphanCount": len(orphan_names),
                "unhealthyCount": len(unhealthy_names),
                "noCpuLimit": no_cpu_limit,
                "noMemLimit": no_mem_limit,
                "noHealthcheck": no_healthcheck,
                "sslipRouters": len(sslip_data_routers) + len(sslip_app_routers),
                "sslipDataRouters": len(sslip_data_routers),
                "dockerSockWorkloads": len(docker_sock_workloads),
                "privilegedWorkloads": len(privileged_workloads),
                "swapMib": round(swap_mib, 1),
                "volumeGib": vol_gib,
                "dbEnginesCount": len(db_engines),
                "dbEngines": sorted(db_engines),
                "hasWhiteboxMetrics": has_whitebox,
                "sharedNetworks": sorted(shared_nets),
                "resticCoveredDbs": sum(1 for c, _ in items if c["Name"].lstrip("/") in restic_covered),
            },
        }

    payload = {
        "available": True,
        "capturedAt": _now_iso(),
        "systems": systems_out,
    }
    with _CACHE_LOCK:
        _CACHE["pillar_h"] = (time.monotonic(), payload)
    return payload


_PG_AUDIT_SQL = r"""
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '8000ms';
SELECT json_build_object(
  'dbName', current_database(),
  'dbSizeBytes', pg_database_size(current_database()),
  'extensions', COALESCE((SELECT json_agg(extname ORDER BY extname) FROM pg_extension WHERE extname IN ('vector','timescaledb','postgis','pg_stat_statements','pgcrypto')), '[]'::json),
  'tableCount', (
    SELECT count(*) FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r','p') AND n.nspname = 'public'
  ),
  'tablesNoPk', (
    SELECT count(*) FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'r' AND n.nspname = 'public'
      AND NOT EXISTS (
        SELECT 1 FROM pg_constraint con
        WHERE con.conrelid = c.oid AND con.contype = 'p'
      )
  ),
  'unindexedFks', (
    SELECT count(*) FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.contype = 'f' AND n.nspname = 'public'
      AND NOT EXISTS (
        SELECT 1 FROM pg_index i
        WHERE i.indrelid = con.conrelid
          AND i.indisvalid
          AND (i.indkey::int2[])[0:array_length(con.conkey,1)-1] = con.conkey
      )
  ),
  'invalidIndexes', (
    SELECT count(*) FROM pg_index i
    JOIN pg_class c ON c.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE NOT i.indisvalid AND n.nspname = 'public'
  ),
  'duplicateIndexes', (
    SELECT count(*) FROM (
      SELECT indrelid, indkey, indclass, indcollation, indisunique, count(*) AS cnt
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND i.indisvalid
      GROUP BY 1,2,3,4,5
      HAVING count(*) > 1
    ) d
  ),
  'tenantTablesTotal', (
    SELECT count(DISTINCT c.oid) FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE c.relkind IN ('r','p') AND n.nspname = 'public'
      AND a.attname IN ('tenant_id','workspace_id','organization_id','company_id')
  ),
  'tenantTablesNoRls', (
    SELECT count(DISTINCT c.oid) FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE c.relkind IN ('r','p') AND n.nspname = 'public'
      AND a.attname IN ('tenant_id','workspace_id','organization_id','company_id')
      AND NOT c.relrowsecurity
  ),
  'permissiveRlsTrue', (
    SELECT count(*) FROM pg_policies
    WHERE schemaname = 'public'
      AND lower(regexp_replace(COALESCE(qual, ''), '\s+', '', 'g')) IN ('true', '(true)')
  ),
  'publicWriteGrants', (
    SELECT count(*) FROM information_schema.role_table_grants
    WHERE grantee = 'PUBLIC'
      AND table_schema = 'public'
      AND privilege_type IN ('INSERT','UPDATE','DELETE')
  ),
  'highBloatTables', (
    SELECT count(*) FROM pg_stat_user_tables
    WHERE schemaname = 'public'
      AND n_dead_tup > 100000
      AND n_dead_tup > GREATEST(n_live_tup, 1) * 0.25
  )
);
COMMIT;
"""


def _discover_pg_user_and_db(container: str) -> tuple[str, str]:
    insp = subprocess.run(
        ["docker", "inspect", container, "--format", "{{json .Config.Env}}"],
        capture_output=True,
        text=True,
        timeout=10,
        shell=False,
        check=True,
    )
    envs = json.loads(insp.stdout) or []
    pg_user = "postgres"
    pg_db_hint = ""
    for line in envs:
        if line.startswith("POSTGRES_USER=") and line.split("=", 1)[1].strip():
            pg_user = line.split("=", 1)[1].strip()
        elif line.startswith("POSTGRES_DB=") and line.split("=", 1)[1].strip():
            pg_db_hint = line.split("=", 1)[1].strip()

    # List non-template databases with size to pick primary application database
    db_list_res = subprocess.run(
        [
            "docker",
            "exec",
            container,
            "psql",
            "-U",
            pg_user,
            "-d",
            "postgres",
            "-t",
            "-A",
            "-F",
            "|",
            "-c",
            "SELECT datname, pg_database_size(datname) FROM pg_database WHERE datistemplate=false ORDER BY 2 DESC;",
        ],
        capture_output=True,
        text=True,
        timeout=10,
        shell=False,
        check=False,
    )
    if db_list_res.returncode != 0 and pg_db_hint:
        return pg_user, pg_db_hint

    rows: list[tuple[str, int]] = []
    for line in db_list_res.stdout.splitlines():
        if "|" in line:
            dn, sz = line.split("|", 1)
            rows.append((dn.strip(), int(sz.strip()) if sz.strip().isdigit() else 0))

    non_default = [r for r in rows if r[0] != "postgres"]
    if non_default:
        return pg_user, non_default[0][0]
    if pg_db_hint:
        return pg_user, pg_db_hint
    return pg_user, (rows[0][0] if rows else "postgres")


def audit_pillar_g_fleet_db() -> dict[str, Any]:
    with _CACHE_LOCK:
        cached = _CACHE.get("pillar_g")
        if cached and (time.monotonic() - cached[0]) < _CACHE_TTL_SEC:
            return cached[1]

    systems_out: dict[str, Any] = {}
    for slug in CANONICAL_SLUGS:
        container = PRIMARY_DB_CONTAINERS.get(slug)
        if not container:
            systems_out[slug] = {
                "systemSlug": slug,
                "applicable": False,
                "containerName": "",
                "scoreG": 100,
                "blockerCount": 0,
                "warningCount": 0,
                "findings": [],
                "metrics": {"stateless": True},
            }
            continue

        try:
            pg_user, db_name = _discover_pg_user_and_db(container)
            res = subprocess.run(
                [
                    "docker",
                    "exec",
                    "-i",
                    container,
                    "psql",
                    "-U",
                    pg_user,
                    "-d",
                    db_name,
                    "-t",
                    "-A",
                    "-v",
                    "ON_ERROR_STOP=1",
                ],
                input=_PG_AUDIT_SQL,
                capture_output=True,
                text=True,
                timeout=15,
                shell=False,
                check=False,
            )
            if res.returncode != 0:
                raise RuntimeError(f"psql rc={res.returncode}")

            # Extract JSON line between BEGIN / SET / COMMIT output
            json_line = ""
            for ln in res.stdout.splitlines():
                s = ln.strip()
                if s.startswith("{") and s.endswith("}"):
                    json_line = s
                    break
            if not json_line:
                raise RuntimeError("No JSON returned from pg_catalog audit")
            m = json.loads(json_line)

            findings: list[dict[str, Any]] = []
            penalty = 0

            tables_no_pk = int(m.get("tablesNoPk") or 0)
            unindexed_fks = int(m.get("unindexedFks") or 0)
            invalid_idx = int(m.get("invalidIndexes") or 0)
            dup_idx = int(m.get("duplicateIndexes") or 0)
            tenant_no_rls = int(m.get("tenantTablesNoRls") or 0)
            perm_rls = int(m.get("permissiveRlsTrue") or 0)
            pub_writes = int(m.get("publicWriteGrants") or 0)
            high_bloat = int(m.get("highBloatTables") or 0)

            if tables_no_pk > 0:
                findings.append({
                    "ruleId": "G1-RELATIONAL-INTEGRITY",
                    "severity": "BLOCKER",
                    "title": "Tabelas sem Primary Key",
                    "detail": f"{tables_no_pk} tabela(s) em public sem PK.",
                    "penalty": 18,
                    "resource": f"{slug}:{db_name}",
                })
                penalty += 18
            if unindexed_fks > 0:
                findings.append({
                    "ruleId": "G1-RELATIONAL-INTEGRITY",
                    "severity": "WARNING",
                    "title": "Foreign Keys sem índice cobrindo",
                    "detail": f"{unindexed_fks} FK(s) sem índice no prefixo de origem.",
                    "penalty": min(12, 4 + unindexed_fks // 3),
                    "resource": f"{slug}:{db_name}",
                })
                penalty += min(12, 4 + unindexed_fks // 3)
            if invalid_idx > 0:
                findings.append({
                    "ruleId": "G2-INDEX-HEALTH-AND-TYPES",
                    "severity": "BLOCKER",
                    "title": "Índices inválidos no catálogo",
                    "detail": f"{invalid_idx} índice(s) com indisvalid=false.",
                    "penalty": 15,
                    "resource": f"{slug}:{db_name}",
                })
                penalty += 15
            if dup_idx > 0:
                findings.append({
                    "ruleId": "G2-INDEX-HEALTH-AND-TYPES",
                    "severity": "WARNING",
                    "title": "Índices duplicados detectados",
                    "detail": f"{dup_idx} grupo(s) de índices duplicados em public.",
                    "penalty": 6,
                    "resource": f"{slug}:{db_name}",
                })
                penalty += 6
            if tenant_no_rls >= 3:
                findings.append({
                    "ruleId": "G3-DB-SECURITY-AND-RLS",
                    "severity": "BLOCKER",
                    "title": "Tabelas multi-tenant sem RLS habilitado",
                    "detail": f"{tenant_no_rls}/{int(m.get('tenantTablesTotal') or 0)} tabelas com coluna de tenant sem ROW LEVEL SECURITY.",
                    "penalty": 25,
                    "resource": f"{slug}:{db_name}",
                })
                penalty += 25
            elif tenant_no_rls > 0:
                findings.append({
                    "ruleId": "G3-DB-SECURITY-AND-RLS",
                    "severity": "WARNING",
                    "title": "Tabelas multi-tenant sem RLS",
                    "detail": f"{tenant_no_rls}/{int(m.get('tenantTablesTotal') or 0)} tabelas com coluna de tenant sem ROW LEVEL SECURITY.",
                    "penalty": 10,
                    "resource": f"{slug}:{db_name}",
                })
                penalty += 10
            if perm_rls > 0:
                findings.append({
                    "ruleId": "G3-DB-SECURITY-AND-RLS",
                    "severity": "BLOCKER",
                    "title": "Políticas RLS permissivas USING (true)",
                    "detail": f"{perm_rls} política(s) RLS com USING (true) em public.",
                    "penalty": 20,
                    "resource": f"{slug}:{db_name}",
                })
                penalty += 20
            if pub_writes > 0:
                findings.append({
                    "ruleId": "G3-DB-SECURITY-AND-RLS",
                    "severity": "BLOCKER",
                    "title": "GRANT de escrita para role PUBLIC",
                    "detail": f"{pub_writes} privilégio(s) INSERT/UPDATE/DELETE concedidos a PUBLIC.",
                    "penalty": 20,
                    "resource": f"{slug}:{db_name}",
                })
                penalty += 20
            if high_bloat > 0:
                findings.append({
                    "ruleId": "G5-STORAGE-BLOAT-HYPERTABLES",
                    "severity": "WARNING",
                    "title": "Tabelas com alto bloat (dead tuples)",
                    "detail": f"{high_bloat} tabela(s) com >100k dead tuples e >25% de razão.",
                    "penalty": 8,
                    "resource": f"{slug}:{db_name}",
                })
                penalty += 8

            score_g = max(0, min(100, 100 - penalty))
            systems_out[slug] = {
                "systemSlug": slug,
                "applicable": True,
                "containerName": container,
                "scoreG": score_g,
                "blockerCount": sum(1 for f in findings if f["severity"] == "BLOCKER"),
                "warningCount": sum(1 for f in findings if f["severity"] == "WARNING"),
                "findings": findings,
                "metrics": {
                    "dbName": m.get("dbName", db_name),
                    "dbSizeGib": round(float(m.get("dbSizeBytes") or 0) / (1024**3), 3),
                    "extensions": m.get("extensions") or [],
                    "tableCount": int(m.get("tableCount") or 0),
                    "tablesNoPk": tables_no_pk,
                    "unindexedFks": unindexed_fks,
                    "invalidIndexes": invalid_idx,
                    "duplicateIndexes": dup_idx,
                    "tenantTablesTotal": int(m.get("tenantTablesTotal") or 0),
                    "tenantTablesNoRls": tenant_no_rls,
                    "permissiveRlsTrue": perm_rls,
                    "publicWriteGrants": pub_writes,
                    "highBloatTables": high_bloat,
                },
            }
        except Exception as exc:
            systems_out[slug] = {
                "systemSlug": slug,
                "applicable": True,
                "containerName": container,
                "scoreG": 50,
                "blockerCount": 0,
                "warningCount": 1,
                "findings": [{
                    "ruleId": "G1-RELATIONAL-INTEGRITY",
                    "severity": "WARNING",
                    "title": "Falha ao inspecionar catálogo PostgreSQL",
                    "detail": str(exc)[:140],
                    "penalty": 50,
                    "resource": container,
                }],
                "metrics": {"error": str(exc)[:140]},
            }

    payload = {
        "available": True,
        "capturedAt": _now_iso(),
        "systems": systems_out,
    }
    with _CACHE_LOCK:
        _CACHE["pillar_g"] = (time.monotonic(), payload)
    return payload


_ARCHGATE_LATEST_SQL = r"""
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '8000ms';
WITH latest AS (
  SELECT DISTINCT ON (target_id)
    id, target_id, commit_or_version, status, blocker_count, warning_count, info_count, pillar_scores, created_at
  FROM archgate_scans
  WHERE target_id LIKE 'sys-%'
  ORDER BY target_id, created_at DESC
)
SELECT json_build_object(
  'scans',
  COALESCE(
    (SELECT json_object_agg(
      l.target_id,
      json_build_object(
        'id', l.id,
        'targetId', l.target_id,
        'commitOrVersion', COALESCE(l.commit_or_version, ''),
        'status', l.status,
        'blockerCount', l.blocker_count,
        'warningCount', l.warning_count,
        'infoCount', l.info_count,
        'pillarScores', COALESCE(l.pillar_scores, '{}'::jsonb),
        'createdAt', l.created_at,
        'findings', COALESCE((
          SELECT json_agg(f_row) FROM (
            SELECT rule_id AS "ruleId", severity, file_path AS "resource",
                   COALESCE(NULLIF(law_or_pattern, ''), rule_id) AS "title",
                   left(message, 200) AS "detail"
            FROM archgate_findings f
            WHERE f.scan_id = l.id AND f.status = 'open'
            ORDER BY CASE f.severity WHEN 'BLOCKER' THEN 0 WHEN 'WARNING' THEN 1 ELSE 2 END, f.rule_id
            LIMIT 4
          ) f_row
        ), '[]'::json)
      )
    ) FROM latest l),
    '{}'::json
  )
);
COMMIT;
"""


def get_latest_archgate_scans() -> dict[str, Any]:
    with _CACHE_LOCK:
        cached = _CACHE.get("archgate_latest")
        if cached and (time.monotonic() - cached[0]) < 10.0:
            return cached[1]

    pg_container = PRIMARY_DB_CONTAINERS["aios-ars-matraix"]
    res = subprocess.run(
        [
            "docker",
            "exec",
            "-i",
            pg_container,
            "psql",
            "-U",
            "postgres",
            "-d",
            "aios",
            "-t",
            "-A",
            "-v",
            "ON_ERROR_STOP=1",
        ],
        input=_ARCHGATE_LATEST_SQL,
        capture_output=True,
        text=True,
        timeout=15,
        shell=False,
        check=False,
    )
    if res.returncode != 0:
        raise RuntimeError(f"psql archgate-latest failed rc={res.returncode}")

    json_lines = [
        ln.strip()
        for ln in res.stdout.splitlines()
        if ln.strip() and ln.strip() not in ("BEGIN", "SET", "COMMIT")
    ]
    json_blob = "\n".join(json_lines)
    if not json_blob.startswith("{"):
        raise RuntimeError("No JSON returned from archgate_scans query")

    parsed = json.loads(json_blob)
    payload = {
        "available": True,
        "capturedAt": _now_iso(),
        "scans": parsed.get("scans") or {},
    }
    with _CACHE_LOCK:
        _CACHE["archgate_latest"] = (time.monotonic(), payload)
    return payload

