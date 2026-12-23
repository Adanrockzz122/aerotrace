declare module "virtual:results" {
  const results: import("../site-data").Results;
  export default results;
}
declare module "virtual:home" {
  const home: {
    calibration: number[];
    main: import("./site/data").HomeCase;
    conflict: import("./site/data").HomeCase;
  };
  export default home;
}
