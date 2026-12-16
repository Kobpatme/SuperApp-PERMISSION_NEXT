import {afterEach,describe,expect,it,vi} from "vitest";
const logEvent=vi.hoisted(()=>vi.fn((...args: unknown[])=>console.warn(`[${String(args[0])}] ${String(args[1])}`)));
vi.mock("@/lib/logger",()=>({logEvent}));
import {getEnvironmentReadiness,warnAboutProductionProxy,getServerEnv} from "./env";
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();vi.clearAllMocks();});
describe("production trusted proxy warning",()=>{
  it("logs a missing APP_ORIGIN error only once outside development",()=>{vi.stubEnv("NODE_ENV","production");vi.stubEnv("APP_ORIGIN",undefined);getServerEnv();getServerEnv();expect(logEvent).toHaveBeenCalledTimes(1);expect(logEvent).toHaveBeenCalledWith("error","security.app_origin_not_configured",expect.objectContaining({message:expect.stringContaining("APP_ORIGIN")}));});
  it("defaults single-session on and parses false strictly",()=>{vi.stubEnv("AUTH_SINGLE_SESSION",undefined);expect(getServerEnv().AUTH_SINGLE_SESSION).toBe(true);vi.stubEnv("AUTH_SINGLE_SESSION","false");expect(getServerEnv().AUTH_SINGLE_SESSION).toBe(false);vi.stubEnv("AUTH_SINGLE_SESSION","yes");expect(()=>getServerEnv()).toThrow("AUTH_SINGLE_SESSION");});
  it.each([["production","0",1],["production","2",0],["development","0",0]])("warns only at production default (%s/%s)",(mode,count,warnings)=>{vi.stubEnv("NODE_ENV",mode);vi.stubEnv("TRUSTED_PROXY_COUNT",count);const spy=vi.spyOn(console,"warn").mockImplementation(()=>{});warnAboutProductionProxy();expect(spy).toHaveBeenCalledTimes(warnings);if(warnings)expect(String(spy.mock.calls[0][0])).toContain("auth.trusted_proxy_not_configured");expect(getServerEnv().TRUSTED_PROXY_COUNT).toBe(Number(count));});
  it("keeps the default at zero without inventing a topology",()=>{vi.stubEnv("TRUSTED_PROXY_COUNT",undefined);expect(getServerEnv().TRUSTED_PROXY_COUNT).toBe(0);});
  it("reports missing and invalid proxy topology as production readiness reasons",()=>{
    vi.stubEnv("NODE_ENV","production");
    vi.stubEnv("TRUSTED_PROXY_COUNT",undefined);
    expect(getEnvironmentReadiness().productionReadinessReasons).toContain("trusted_proxy_not_configured");
    vi.stubEnv("TRUSTED_PROXY_COUNT","not-a-count");
    expect(getEnvironmentReadiness().productionReadinessReasons).toContain("trusted_proxy_invalid");
  });
});
