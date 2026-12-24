# create-verification-skill の適応意図

pstack から取り込む。作る skill の置き場を `.cursor/skills/` から、home repo（無ければその repo）の `.agents/skills/` に変える。機能は複数の repo にまたがり、要件も home repo にあるため。feature map の各ファイルに `Requirements` の節を足し、作る理由と今の要件を持たせる。リリースした後に、今の要件と動かし方を 1 か所で読めるようにするため。要件はオーナーが合意したものだけを書く。コードから推測して書くと、不具合が要件になる。アプリは、PR の preview 環境があればそれを開き、無いときだけ手元で起動する。preview は本番と同じ仕組みで動くので、利用者が見るものに近いため。preview が本番のデータを使うなら、書き込んではいけない操作を skill に書く。それ以外は原本のまま保つ。
