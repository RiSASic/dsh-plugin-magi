export const DEFAULT_AUTOMATION=Object.freeze({mode:'rules',scopes:['research','architecture'],protectedTools:[],excludedTools:['read','read_image','glob','grep'],ttlMs:1800000})
export function automationPolicy(policy){return {...DEFAULT_AUTOMATION,...policy.automation,mode:policy.integrationEnabled&&policy.reviewPlans?(policy.automation?.mode??'rules'):'off'}}
