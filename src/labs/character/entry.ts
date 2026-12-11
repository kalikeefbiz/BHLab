const query = new URLSearchParams(location.search);
if (["p", "c", "t", "studio", "grid"].some((k) => query.has(k)))
  void import("./main");
else void import("./motion");
