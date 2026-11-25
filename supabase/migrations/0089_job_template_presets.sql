-- Reviewable migration: add owner-defined job-template roles (staff / section / manager)
-- with KPI separation. Inserts roles and role_permissions only.
-- No positions, no team assignments, no user assignments.
-- Idempotent on replay: ON CONFLICT (code) DO NOTHING for roles,
-- ON CONFLICT (role_id, permission_code) DO NOTHING for role_permissions.
-- Source: src/lib/job-template-presets.ts (owner-defined capability catalog).
DO $presets$
DECLARE
    preset jsonb;
    created_id uuid;
BEGIN
    FOR preset IN
        SELECT value
        FROM jsonb_array_elements($json$[
          {
            "key": "staff",
            "roleCode": "work_staff",
            "nameTh": "พนักงาน",
            "descriptionTh": "ทำงานและติดตามงานของตนเอง โดยไม่เห็นงานของเพื่อนร่วมทีม",
            "visibilityTh": "เห็นงานใคร: เฉพาะงานของตนเอง",
            "kpiRightsTh": "KPI ของตนเองเท่านั้น",
            "defaultScopeType": "OWN",
            "capabilities": [
              {"code": "work.task.read", "scopeType": "OWN"},
              {"code": "work.task.create", "scopeType": "OWN"},
              {"code": "work.task.update", "scopeType": "OWN"},
              {"code": "work.note.create", "scopeType": "OWN"},
              {"code": "kpi.score.read", "scopeType": "OWN"}
            ]
          },
          {
            "key": "section",
            "roleCode": "work_section",
            "nameTh": "หัวหน้าส่วน",
            "descriptionTh": "ดูและมอบหมายงานของพนักงานในทีมตนเอง พร้อมดูภาพรวม KPI ทีม",
            "visibilityTh": "เห็นงานใคร: พนักงานในทีมตนเอง",
            "kpiRightsTh": "KPI ของตนเอง และ KPI ทีม",
            "defaultScopeType": "TEAM",
            "capabilities": [
              {"code": "work.task.read", "scopeType": "TEAM"},
              {"code": "work.task.create", "scopeType": "TEAM"},
              {"code": "work.task.update", "scopeType": "TEAM"},
              {"code": "work.note.create", "scopeType": "TEAM"},
              {"code": "work.task.assign", "scopeType": "TEAM"},
              {"code": "work.report.read", "scopeType": "TEAM"},
              {"code": "kpi.score.read", "scopeType": "OWN"},
              {"code": "kpi.team.read", "scopeType": "TEAM"}
            ]
          },
          {
            "key": "manager",
            "roleCode": "work_manager",
            "nameTh": "ผู้จัดการ",
            "descriptionTh": "ดู มอบหมาย และรายงานงานของทุกทีมที่ได้รับมอบหมาย โดยรองรับหลายทีม",
            "visibilityTh": "เห็นงานใคร: ทุกทีมที่ได้รับมอบหมาย",
            "kpiRightsTh": "KPI ของตนเอง และ KPI ทีมที่ได้รับมอบหมาย",
            "defaultScopeType": "SELECTED_TEAMS",
            "capabilities": [
              {"code": "work.task.read", "scopeType": "SELECTED_TEAMS"},
              {"code": "work.task.assign", "scopeType": "SELECTED_TEAMS"},
              {"code": "work.report.read", "scopeType": "SELECTED_TEAMS"},
              {"code": "kpi.team.read", "scopeType": "SELECTED_TEAMS"},
              {"code": "kpi.score.read", "scopeType": "OWN"}
            ]
          }
        ]$json$::jsonb) LOOP
        created_id := NULL;
        INSERT INTO public.roles(code, name, description, is_system)
        VALUES (preset->>'roleCode', preset->>'nameTh', preset->>'descriptionTh', false)
        ON CONFLICT (code) DO NOTHING
        RETURNING id INTO created_id;
        IF created_id IS NOT NULL THEN
            INSERT INTO public.role_permissions(role_id, permission_code)
            SELECT created_id, item->>'code'
            FROM jsonb_array_elements(preset->'capabilities') AS item
            ON CONFLICT (role_id, permission_code) DO NOTHING;
        END IF;
    END LOOP;
END $presets$;
